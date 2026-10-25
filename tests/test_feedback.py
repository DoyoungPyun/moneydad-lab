"""Run: python -m unittest discover -s tests -p test_feedback.py -v"""
from contextlib import contextmanager, closing
import http.client
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server import FeedbackServer


class FeedbackTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.database = Path(self.temp.name) / 'feedback.sqlite3'
        self.sequence = 0
        self.start_server()

    def start_server(self):
        self.server = FeedbackServer(('127.0.0.1', 0), self.database, 'test-only-admin-password')
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def stop_server(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def tearDown(self):
        self.stop_server()
        self.temp.cleanup()

    def call(self, path, method='GET', data=None, cookie=None, headers=None):
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        request_headers = {'Content-Type': 'application/json', 'X-MoneyDad-Request': '1'}
        if cookie:
            request_headers['Cookie'] = cookie
        request_headers.update(headers or {})
        body = json.dumps(data).encode() if data is not None else None
        connection.request(method, path, body=body, headers=request_headers)
        response = connection.getresponse()
        raw = response.read()
        result = json.loads(raw) if 'application/json' in response.getheader('Content-Type', '') else raw
        status, response_headers = response.status, dict(response.getheaders())
        connection.close()
        return status, result, response_headers

    def post(self, **kwargs):
        self.sequence += 1
        data = {'nickname': '별명', 'title': '개선 요청 ' + str(self.sequence), 'message': '요청 내용', 'publicConsent': True}
        data.update(kwargs)
        status, result, _ = self.call('/api/requests', 'POST', data)
        self.assertEqual(status, 201, result)
        return result

    def login(self):
        status, _, headers = self.call('/api/admin/login', 'POST', {'password': 'test-only-admin-password'})
        self.assertEqual(status, 200)
        self.assertIn('HttpOnly', headers['Set-Cookie'])
        self.assertIn('SameSite=Strict', headers['Set-Cookie'])
        return headers['Set-Cookie'].split(';')[0]

    def test_anonymous_creation_public_listing_without_delete_secret(self):
        posted = self.post(message='<script>alert(1)</script>')
        status, listing, _ = self.call('/api/requests')
        self.assertEqual(status, 200)
        self.assertEqual(listing['total'], 1)
        self.assertEqual(listing['items'][0]['message'], '<script>alert(1)</script>')
        self.assertNotIn('delete_hash', listing['items'][0])
        self.assertNotIn(posted['deleteToken'], json.dumps(listing))

    def test_only_operator_can_reply_and_edit(self):
        item = self.post()
        path = f'/api/requests/{item["id"]}/reply'
        self.assertEqual(self.call(path, 'PUT', {'reply': '사칭 답변'})[0], 401)
        cookie = self.login()
        self.assertEqual(self.call(path, 'PUT', {'reply': '확인했습니다'}, cookie)[0], 200)
        self.assertEqual(self.call(path, 'PUT', {'reply': '수정 답변'}, cookie)[0], 200)
        self.assertEqual(self.call('/api/requests')[1]['items'][0]['reply'], '수정 답변')

    def test_author_delete_requires_own_secret(self):
        first, second = self.post(), self.post()
        path = f'/api/requests/{first["id"]}'
        self.assertEqual(self.call(path, 'DELETE', {'deleteToken': second['deleteToken']})[0], 403)
        self.assertEqual(self.call(path, 'DELETE', {'deleteToken': first['deleteToken']})[0], 200)
        self.assertEqual(self.call('/api/requests')[1]['total'], 1)

    def test_admin_delete_and_logout_revoke_access(self):
        item, cookie = self.post(), self.login()
        self.assertTrue(self.call('/api/admin/session', cookie=cookie)[1]['admin'])
        self.assertEqual(self.call(f'/api/requests/{item["id"]}', 'DELETE', {}, cookie)[0], 200)
        self.call('/api/admin/logout', 'POST', {}, cookie)
        self.assertFalse(self.call('/api/admin/session', cookie=cookie)[1]['admin'])

    def test_invalid_values_consent_limits(self):
        for change in [{'nickname': ''}, {'title': 'x' * 101}, {'message': 'x' * 2001}, {'publicConsent': False}, {'message': 123}]:
            data = {'nickname': '별명', 'title': '제목', 'message': '내용', 'publicConsent': True, **change}
            self.assertEqual(self.call('/api/requests', 'POST', data)[0], 400)

    def test_origin_header_and_size_guards(self):
        data = {'nickname': '별명', 'title': '제목', 'message': '내용', 'publicConsent': True}
        self.assertEqual(self.call('/api/requests', 'POST', data, headers={'Origin': 'https://unrelated.example'})[0], 403)
        self.assertEqual(self.call('/api/requests', 'POST', data, headers={'X-MoneyDad-Request': ''})[0], 403)
        self.assertEqual(self.call('/api/requests', 'POST', data, headers={'Sec-Fetch-Site': 'cross-site'})[0], 403)
        self.assertEqual(self.call('/api/requests', 'POST', data, headers={'Content-Length': '25000'})[0], 400)

    def test_throttling_registration_and_login(self):
        for _ in range(5):
            self.post()
        self.assertEqual(self.call('/api/requests', 'POST', {'nickname': '별명', 'title': '제목', 'message': '내용', 'publicConsent': True})[0], 429)
        for _ in range(5):
            self.assertEqual(self.call('/api/admin/login', 'POST', {'password': 'wrong'})[0], 401)
        self.assertEqual(self.call('/api/admin/login', 'POST', {'password': 'wrong'})[0], 429)

    def test_pagination(self):
        with self.server.connect() as db:
            for i in range(25):
                db.execute('INSERT INTO requests(nickname,title,message,created_at,delete_hash) VALUES(?,?,?,?,?)', ('별명', str(i), '내용', '2026-01-01T00:00:00+00:00', 'unused'))
        first, second = self.call('/api/requests')[1], self.call('/api/requests?page=2')[1]
        self.assertEqual(len(first['items']), 20)
        self.assertEqual(len(second['items']), 5)
        self.assertEqual(first['items'][0]['title'], '24')
        self.assertEqual(self.call('/api/requests?page=invalid')[0], 400)

    def test_database_survives_restart_sessions_do_not(self):
        item, cookie = self.post(), self.login()
        self.call(f'/api/requests/{item["id"]}/reply', 'PUT', {'reply': '보관되는 답변'}, cookie)
        self.stop_server()
        self.start_server()
        self.assertEqual(self.call('/api/requests')[1]['items'][0]['reply'], '보관되는 답변')
        self.assertFalse(self.call('/api/admin/session', cookie=cookie)[1]['admin'])
        self.assertEqual(self.call(f'/api/requests/{item["id"]}', 'DELETE', {'deleteToken': item['deleteToken']})[0], 200)

    def test_private_files_not_served_static_still_works(self):
        for path in ['/data/feedback.sqlite3', '/server.py', '/../server.py', '/.git/config', '/api/unknown']:
            self.assertEqual(self.call(path)[0], 404, path)
        self.assertEqual(self.call('/')[0], 200)
        self.assertEqual(self.call('/feedback.js')[0], 200)
        self.assertEqual(self.call('/api/requests/999/reply', 'PUT', {'reply': '답변'}, self.login())[0], 404)

    def test_duplicate_and_honeypot(self):
        self.post(title='동일 제목', message='동일 내용')
        body = {'nickname': '다른 별명', 'title': '동일 제목', 'message': '동일 내용', 'publicConsent': True}
        self.assertEqual(self.call('/api/requests', 'POST', body)[0], 429)
        body.update(title='새 제목', website='bot.example')
        self.assertEqual(self.call('/api/requests', 'POST', body)[0], 400)
        self.assertEqual(self.call('/api/requests')[1]['total'], 1)

    def test_concurrent_duplicate_insertion_is_atomic(self):
        body = {'nickname':'별명','title':'동시 등록','message':'같은 요청','publicConsent':True}
        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses = list(pool.map(lambda _: self.call('/api/requests', 'POST', body)[0], range(2)))
        self.assertEqual(sorted(statuses), [201, 429])
        self.assertEqual(self.call('/api/requests')[1]['total'], 1)

    def test_session_signature_expiry_and_secure_cookie(self):
        self.server.secure_cookie = True
        status, _, headers = self.call('/api/admin/login', 'POST', {'password': 'test-only-admin-password'})
        self.assertEqual(status, 200)
        self.assertIn('; Secure', headers['Set-Cookie'])
        cookie = headers['Set-Cookie'].split(';')[0]
        self.assertFalse(self.call('/api/admin/session', cookie=cookie[:-1] + ('0' if cookie[-1] != '0' else '1'))[1]['admin'])
        token = cookie.split('=', 1)[1]
        self.server.sessions[token] = time.monotonic() - 1
        self.assertFalse(self.call('/api/admin/session', cookie=cookie)[1]['admin'])

    def test_retention_requires_admin_confirmation_and_setting(self):
        item = self.post()
        with self.server.connect() as db:
            db.execute('UPDATE requests SET created_at=? WHERE id=?', ('2020-01-01T00:00:00+00:00', item['id']))
        self.post()
        self.assertEqual(self.call('/api/admin/cleanup', 'POST', {'confirm': True})[0], 401)
        cookie = self.login()
        self.assertEqual(self.call('/api/admin/cleanup', 'POST', {'confirm': True}, cookie)[0], 400)
        self.server.retention_days = 30
        self.assertEqual(self.call('/api/admin/cleanup', 'POST', {}, cookie)[0], 400)
        self.assertEqual(self.call('/api/admin/cleanup', 'POST', {'confirm': True}, cookie)[1]['deleted'], 1)
        listing = self.call('/api/requests')[1]
        self.assertEqual(listing['total'], 1)
        self.assertNotEqual(listing['items'][0]['id'], item['id'])
        self.assertEqual(self.call(f'/api/requests/{item["id"]}', 'DELETE', {}, cookie)[0], 404)

    def test_db_read_write_errors_are_generic(self):
        @contextmanager
        def broken():
            import sqlite3
            raise sqlite3.OperationalError('/private/secret/database.sqlite3')
            yield
        self.server.connect = broken
        for method, body in [('GET', None), ('POST', {'nickname':'별명','title':'제목','message':'내용','publicConsent':True})]:
            status, result, _ = self.call('/api/requests', method, body)
            self.assertEqual(status, 503)
            self.assertNotIn('secret', json.dumps(result))

    def test_security_and_cache_headers(self):
        _, _, headers = self.call('/')
        self.assertEqual(headers['Cache-Control'], 'no-cache')
        self.assertEqual(headers['X-Content-Type-Options'], 'nosniff')
        self.assertIn("frame-ancestors 'none'", headers['Content-Security-Policy'])
        self.assertIn('camera=()', headers['Permissions-Policy'])
        self.assertNotIn('Strict-Transport-Security', headers)

    def test_malformed_json_types_and_ids(self):
        for value in [[], 'text', 12, None]:
            if value is not None:
                self.assertEqual(self.call('/api/requests', 'POST', value)[0], 400)
        for path in ['/api/requests/-1', '/api/requests/abc', '/api/requests/99999999999999999999']:
            self.assertEqual(self.call(path, 'DELETE', {})[0], 404)
        connection = http.client.HTTPConnection(*self.server.server_address, timeout=5)
        connection.request('POST', '/api/requests', body=b'{"value": NaN}', headers={'Content-Type':'application/json','X-MoneyDad-Request':'1'})
        response = connection.getresponse()
        self.assertEqual(response.status, 400)
        response.read()
        connection.close()

    def test_forwarded_ip_cannot_bypass_login_limit(self):
        for i in range(6):
            status = self.call('/api/admin/login', 'POST', {'password':'wrong'}, headers={'X-Forwarded-For':f'192.0.2.{i}'})[0]
            self.assertEqual(status, 401 if i < 5 else 429)

    def test_production_missing_secrets_refuses_startup(self):
        env = dict(os.environ, APP_ENV='production')
        env.pop('MONEYDAD_ADMIN_PASSWORD', None)
        env.pop('SESSION_SECRET', None)
        result = subprocess.run([sys.executable, str(Path(__file__).resolve().parents[1] / 'server.py')], env=env, capture_output=True, timeout=10)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(b'SESSION_SECRET', result.stderr)

    def test_database_migration_and_package_allowlist(self):
        from tools.migrate_database import migrate
        from tools.package_release import build
        import zipfile
        self.post()
        target = Path(self.temp.name) / 'migrated.sqlite3'
        migrate(self.database, target)
        import sqlite3
        with closing(sqlite3.connect(target)) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM requests').fetchone()[0], 1)
        with self.assertRaises(ValueError):
            migrate(self.database, target)
        # Build is invoked only after release documentation has been generated.
        archive = build(Path(self.temp.name) / 'release.zip')
        with zipfile.ZipFile(archive) as package:
            self.assertIsNone(package.testzip())
            self.assertIn('.env.example', package.namelist())
            self.assertFalse(any(name.startswith(('data/', '.git/', '.artifacts/')) or name.endswith(('.sqlite3', '-wal', '-shm')) for name in package.namelist()))


if __name__ == '__main__':
    unittest.main()
