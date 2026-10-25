"""MoneyDad static calculators + anonymous feedback. Python standard library only."""
import argparse
import getpass
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import sys
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone
from contextlib import contextmanager
from http import cookies
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parent
SESSION_SECONDS = 8 * 3600


def default_database():
    base = Path(os.environ.get('LOCALAPPDATA', Path.home() / '.local' / 'share'))
    return base / 'MoneyDadLAB' / 'feedback.sqlite3'


class FeedbackServer(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64

    def __init__(self, address, database, password, secure_cookie=False, session_secret=None, retention_days=0):
        self.database = Path(database)
        if self.database.resolve().is_relative_to((ROOT / 'static').resolve()):
            raise ValueError('DB는 공개 static 폴더 밖에 저장해야 합니다.')
        self.database.parent.mkdir(parents=True, exist_ok=True)
        self.salt = secrets.token_bytes(16)
        self.password_hash = self.password_digest(password)
        self.sessions = {}
        self.attempts = {}
        self.lock = threading.Lock()
        self.secure_cookie = secure_cookie
        self.session_secret = (session_secret or secrets.token_urlsafe(48)).encode()
        self.retention_days = retention_days
        self.workers = threading.BoundedSemaphore(32)
        with self.connect() as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.execute('''CREATE TABLE IF NOT EXISTS requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT, nickname TEXT NOT NULL,
                title TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL,
                delete_hash TEXT NOT NULL, reply TEXT NOT NULL DEFAULT '',
                replied_at TEXT NOT NULL DEFAULT '')''')
        super().__init__(address, Handler)

    def process_request(self, request, client_address):
        if not self.workers.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.workers.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.workers.release()

    def sign_session(self, nonce):
        return nonce + '.' + hmac.new(self.session_secret, nonce.encode(), hashlib.sha256).hexdigest()

    def cleanup(self):
        if not self.retention_days:
            raise ValueError('보유 기간이 설정되지 않았습니다.')
        cutoff = (datetime.now(timezone.utc) - timedelta(days=self.retention_days)).isoformat()
        with self.connect() as db:
            return db.execute('DELETE FROM requests WHERE julianday(created_at) < julianday(?)', (cutoff,)).rowcount

    def handle_error(self, request, client_address):
        # Do not print request bodies, addresses, tokens, paths or tracebacks.
        print('MoneyDad: request processing failed', flush=True)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(self.database, timeout=10)
        db.row_factory = sqlite3.Row
        try:
            with db:
                yield db
        finally:
            db.close()

    def password_digest(self, password):
        return hashlib.pbkdf2_hmac('sha256', password.encode(), self.salt, 200_000)

    def limited(self, address, kind, limit, seconds):
        now = time.monotonic()
        # IP is used only for in-memory throttling and is never written to the DB.
        key = (address, kind)
        with self.lock:
            self.attempts = {k: v for k, v in self.attempts.items() if v and v[-1] > now - 900}
            history = [t for t in self.attempts.get(key, []) if t > now - seconds]
            if len(history) >= limit or len(self.attempts) >= 10000:
                return True
            self.attempts[key] = history + [now]
        return False


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / 'static'), **kwargs)

    def setup(self):
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, *_):
        # Avoid persisting visitor IP, request content or credentials in logs.
        pass

    def do_HEAD(self):
        self.send_error(405)

    def end_headers(self):
        # Revalidate local assets so saved UI changes appear on refresh.
        if not self.path.split('?', 1)[0].startswith('/api/'):
            self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; form-action 'self'")
        super().end_headers()

    def json_response(self, status, data, cookie=None):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        if cookie:
            self.send_header('Set-Cookie', cookie)
        self.end_headers()
        self.wfile.write(body)

    def admin(self):
        jar = cookies.SimpleCookie()
        try:
            jar.load(self.headers.get('Cookie', ''))
            token = jar['moneydad_admin'].value if 'moneydad_admin' in jar else ''
        except cookies.CookieError:
            return False
        if not re.fullmatch(r'[A-Za-z0-9_-]{43}\.[0-9a-f]{64}', token):
            return False
        nonce = token.rsplit('.', 1)[0]
        if not hmac.compare_digest(self.server.sign_session(nonce), token):
            return False
        with self.server.lock:
            self.server.sessions = {k: expiry for k, expiry in self.server.sessions.items() if expiry > time.monotonic()}
            return token in self.server.sessions

    def session_cookie(self, token, age):
        return f'moneydad_admin={token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age={age}' + ('; Secure' if self.server.secure_cookie else '')

    def read_body(self):
        # A custom header + same-origin check prevents cross-site form submissions.
        if self.headers.get('X-MoneyDad-Request') != '1':
            raise PermissionError('이 사이트의 요청 화면을 이용해 주세요.')
        origin = self.headers.get('Origin')
        if self.headers.get('Sec-Fetch-Site') == 'cross-site':
            raise PermissionError('다른 사이트에서 보낸 요청입니다.')
        if origin:
            parsed = urlsplit(origin)
            if parsed.scheme not in ('http', 'https') or parsed.netloc != self.headers.get('Host'):
                raise PermissionError('다른 사이트에서 보낸 요청입니다.')
        if self.headers.get_content_type() != 'application/json':
            raise ValueError('JSON 요청만 사용할 수 있습니다.')
        if self.headers.get('Transfer-Encoding') or len(self.headers.get_all('Content-Length', [])) != 1:
            self.close_connection = True
            raise ValueError('잘못된 요청 크기입니다.')
        try:
            size = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            raise ValueError('잘못된 요청 크기입니다.') from None
        if size < 1 or size > 20000:
            self.close_connection = True
            raise ValueError('요청 크기가 너무 크거나 비어 있습니다.')
        try:
            body = json.loads(self.rfile.read(size), parse_constant=lambda value: (_ for _ in ()).throw(ValueError('Invalid constant')))
        except (ValueError, UnicodeError, RecursionError):
            raise ValueError('요청 내용을 확인해 주세요.') from None
        if not isinstance(body, dict):
            raise ValueError('요청 내용을 확인해 주세요.')
        return body

    @staticmethod
    def text(body, name, minimum, maximum):
        value = body.get(name)
        if not isinstance(value, str) or not minimum <= len(value.strip()) <= maximum:
            label = {'nickname': '별명', 'title': '제목', 'message': '요청 내용', 'reply': '답변', 'password': '비밀번호'}.get(name, name)
            raise ValueError(f'{label}: {minimum}~{maximum}자로 입력해 주세요.')
        return value.strip()

    @staticmethod
    def now():
        from datetime import datetime, timezone
        return datetime.now(timezone.utc).isoformat(timespec='seconds')

    def do_GET(self):
        try:
            if self.server.limited(self.client_address[0], 'read', 240, 60):
                return self.json_response(429, {'error': '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.'})
            return self.get_request()
        except ValueError:
            return self.json_response(400, {'error': '잘못된 요청 경로입니다.'})
        except sqlite3.Error:
            return self.json_response(503, {'error': '저장소를 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.'})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception:
            self.server.handle_error(None, None)
            return self.json_response(500, {'error': '요청을 처리하지 못했습니다.'})

    def get_request(self):
        path = urlsplit(self.path).path
        if path == '/api/admin/session':
            return self.json_response(200, {'admin': self.admin(), 'retentionDays': self.server.retention_days})
        if path == '/api/requests':
            params = parse_qs(urlsplit(self.path).query)
            try:
                page = max(1, min(1000000, int(params.get('page', ['1'])[0])))
            except ValueError:
                return self.json_response(400, {'error': '페이지 번호를 확인해 주세요.'})
            with self.server.connect() as db:
                total = db.execute('SELECT COUNT(*) FROM requests').fetchone()[0]
                rows = db.execute('SELECT id,nickname,title,message,created_at,reply,replied_at FROM requests ORDER BY id DESC LIMIT 20 OFFSET ?', ((page - 1) * 20,)).fetchall()
            return self.json_response(200, {'items': [dict(row) for row in rows], 'total': total, 'page': page, 'pageSize': 20})
        if path.startswith('/api/'):
            return self.json_response(404, {'error': '요청 경로가 없습니다.'})
        # Serve only the public static directory, including after symlink resolution.
        translated = Path(self.translate_path(path)).resolve()
        public = (ROOT / 'static').resolve()
        if not translated.is_relative_to(public) or any(part.startswith('.') for part in translated.relative_to(public).parts):
            return self.send_error(404)
        if translated.is_dir() and not (translated / 'index.html').is_file():
            return self.send_error(404)
        super().do_GET()

    def mutate(self):
        try:
            try:
                path = urlsplit(self.path).path
            except ValueError:
                raise ValueError('잘못된 요청 경로입니다.') from None
            if self.server.limited(self.client_address[0], 'write', 120, 60):
                self.close_connection = True
                return self.json_response(429, {'error': '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.'})
            body = self.read_body()
            if path == '/api/admin/login' and self.command == 'POST':
                if self.server.limited(self.client_address[0], 'login', 5, 900):
                    return self.json_response(429, {'error': '로그인 시도가 많습니다. 15분 후 다시 시도해 주세요.'})
                password = self.text(body, 'password', 1, 1024)
                if not hmac.compare_digest(self.server.password_digest(password), self.server.password_hash):
                    return self.json_response(401, {'error': '운영자 비밀번호가 일치하지 않습니다.'})
                token = self.server.sign_session(secrets.token_urlsafe(32))
                with self.server.lock:
                    self.server.sessions = {k: v for k, v in self.server.sessions.items() if v > time.monotonic()}
                    if len(self.server.sessions) >= 100:
                        self.server.sessions.pop(next(iter(self.server.sessions)))
                    self.server.sessions[token] = time.monotonic() + SESSION_SECONDS
                return self.json_response(200, {'admin': True}, self.session_cookie(token, SESSION_SECONDS))
            if path == '/api/admin/cleanup' and self.command == 'POST':
                if not self.admin():
                    return self.json_response(401, {'error': '운영자 인증이 필요합니다.'})
                if body.get('confirm') is not True:
                    raise ValueError('삭제 확인이 필요합니다.')
                return self.json_response(200, {'deleted': self.server.cleanup()})
            if path == '/api/admin/logout' and self.command == 'POST':
                jar = cookies.SimpleCookie()
                jar.load(self.headers.get('Cookie', ''))
                with self.server.lock:
                    if 'moneydad_admin' in jar:
                        self.server.sessions.pop(jar['moneydad_admin'].value, None)
                return self.json_response(200, {'admin': False}, self.session_cookie('', 0))
            if path == '/api/requests' and self.command == 'POST':
                nickname = self.text(body, 'nickname', 1, 20)
                title = self.text(body, 'title', 1, 100)
                message = self.text(body, 'message', 1, 2000)
                if body.get('publicConsent') is not True:
                    raise ValueError('별명과 요청 내용의 공개에 동의해 주세요.')
                if body.get('website', '') != '':
                    raise ValueError('요청을 등록할 수 없습니다.')
                if self.server.limited(self.client_address[0], 'post', 5, 600):
                    return self.json_response(429, {'error': '요청 등록이 많습니다. 10분 후 다시 시도해 주세요.'})
                token = secrets.token_urlsafe(32)
                digest = hashlib.sha256(token.encode()).hexdigest()
                with self.server.connect() as db:
                    # Serialize duplicate check and insert across concurrent requests.
                    db.execute('BEGIN IMMEDIATE')
                    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
                    duplicate = db.execute('SELECT 1 FROM requests WHERE title=? AND message=? AND julianday(created_at)>=julianday(?) LIMIT 1', (title, message, cutoff)).fetchone()
                    if duplicate:
                        return self.json_response(429, {'error': '같은 내용이 최근 등록되었습니다. 잠시 후 다시 시도해 주세요.'})
                    cursor = db.execute('INSERT INTO requests(nickname,title,message,created_at,delete_hash) VALUES(?,?,?,?,?)', (nickname, title, message, self.now(), digest))
                    request_id = cursor.lastrowid
                return self.json_response(201, {'id': request_id, 'deleteToken': token})
            match = re.fullmatch(r'/api/requests/(\d{1,18})(/reply)?', path)
            if not match:
                return self.json_response(404, {'error': '요청 경로가 없습니다.'})
            request_id, reply_path = int(match[1]), match[2]
            is_admin = self.admin()
            with self.server.connect() as db:
                row = db.execute('SELECT * FROM requests WHERE id=?', (request_id,)).fetchone()
                if row is None:
                    return self.json_response(404, {'error': '요청 글을 찾지 못했습니다.'})
                if reply_path and self.command == 'PUT':
                    if not is_admin:
                        return self.json_response(401, {'error': '운영자 인증이 필요합니다.'})
                    reply = self.text(body, 'reply', 1, 4000)
                    db.execute('UPDATE requests SET reply=?,replied_at=? WHERE id=?', (reply, self.now(), request_id))
                elif not reply_path and self.command == 'DELETE':
                    token = body.get('deleteToken', '')
                    if not isinstance(token, str) or len(token) > 200:
                        raise ValueError('삭제 권한을 확인해 주세요.')
                    if not is_admin and not hmac.compare_digest(hashlib.sha256(token.encode()).hexdigest(), row['delete_hash']):
                        return self.json_response(403, {'error': '작성한 브라우저 또는 운영자만 삭제할 수 있습니다.'})
                    db.execute('DELETE FROM requests WHERE id=?', (request_id,))
                else:
                    return self.json_response(405, {'error': '지원하지 않는 요청 방식입니다.'})
            return self.json_response(200, {'ok': True})
        except PermissionError as error:
            self.close_connection = True
            self.json_response(403, {'error': str(error)})
        except ValueError as error:
            self.json_response(400, {'error': str(error)})
        except sqlite3.Error:
            self.json_response(503, {'error': '저장소를 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.'})
        except TimeoutError:
            self.close_connection = True
            self.json_response(408, {'error': '요청 시간이 초과되었습니다.'})
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True
        except Exception:
            self.server.handle_error(None, None)
            self.json_response(500, {'error': '요청을 처리하지 못했습니다.'})

    do_POST = mutate
    do_PUT = mutate
    do_DELETE = mutate


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--host', default=os.environ.get('APP_HOST', '127.0.0.1'))
    parser.add_argument('--port', type=int, default=os.environ.get('APP_PORT', '8766'))
    parser.add_argument('--database', type=Path, default=Path(os.environ.get('DATABASE_PATH') or default_database()))
    parser.add_argument('--secure-cookie', action='store_true', help='Enable for HTTPS deployment behind a reverse proxy')
    parser.add_argument('--open-browser', action='store_true')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('포트는 1~65535 범위여야 합니다.')
    if args.database.resolve().is_relative_to((ROOT / 'static').resolve()):
        parser.error('DB는 공개 static 폴더 밖에 저장해야 합니다.')
    environment = os.environ.get('APP_ENV', 'development')
    if environment not in ('development', 'test', 'production'):
        parser.error('APP_ENV는 development, test, production 중 하나여야 합니다.')
    password = os.environ.get('MONEYDAD_ADMIN_PASSWORD')
    secret = os.environ.get('SESSION_SECRET')
    if environment == 'production':
        if not password or not secret or len(secret) < 32:
            parser.error('운영환경에는 MONEYDAD_ADMIN_PASSWORD 및 32자 이상의 SESSION_SECRET이 필요합니다.')
        if not args.secure_cookie:
            parser.error('운영환경에는 HTTPS 프록시와 --secure-cookie 설정이 필요합니다.')
        if not args.database.is_absolute() or args.database.resolve().is_relative_to(ROOT):
            parser.error('운영 DB는 소스 폴더 밖의 절대 경로로 설정하세요.')
    try:
        retention = int(os.environ.get('RETENTION_DAYS', '0'))
        if not 0 <= retention <= 36500:
            raise ValueError
    except ValueError:
        parser.error('RETENTION_DAYS는 0~36500 범위의 정수여야 합니다.')
    legacy = ROOT / 'data' / 'feedback.sqlite3'
    if environment != 'production' and not args.database.exists() and legacy.exists() and not os.environ.get('DATABASE_PATH') and not any(arg.startswith('--database') for arg in sys.argv):
        # Preserve existing data; migrate explicitly with SQLite backup after stopping the old server.
        args.database = legacy
        print('기존 게시판 DB를 유지합니다. 운영 배포 전 DATABASE_PATH로 별도 저장소를 지정하세요.')
    if not password:
        print('고객은 로그인 없이 이용합니다. 운영자 답변용 비밀번호를 설정하세요.')
        password = getpass.getpass('운영자 비밀번호 (12자 이상): ')
        if password != getpass.getpass('운영자 비밀번호 확인: '):
            parser.error('비밀번호가 일치하지 않습니다.')
    if not 12 <= len(password) <= 1024:
        parser.error('운영자 비밀번호는 12~1024자여야 합니다.')
    with FeedbackServer((args.host, args.port), args.database, password, args.secure_cookie, secret, retention) as server:
        print(f'MoneyDad LAB FREE v1.2.3: http://{args.host}:{args.port}/ (종료: Ctrl+C)')
        print('게시판은 설정된 DB에 저장됩니다. 운영자 비밀번호와 세션은 브라우저 저장소에 저장하지 않습니다.')
        if args.open_browser:
            import webbrowser
            webbrowser.open(f'http://127.0.0.1:{args.port}/')
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    try:
        main()
    except (OSError, sqlite3.Error):
        print('서버를 시작하지 못했습니다. 포트 사용 여부와 DB 저장소 접근 권한을 확인하세요.', file=sys.stderr)
        sys.exit(1)
