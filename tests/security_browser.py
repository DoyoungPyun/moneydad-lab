"""Real browser security/UI smoke with enforced CSP and a temporary database."""
import json
from pathlib import Path
import secrets
import sys
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server import FeedbackServer
from playwright.sync_api import sync_playwright


def main():
    report = {}
    browsers = [Path(r'C:\Program Files\Google\Chrome\Application\chrome.exe'),
                Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')]
    with tempfile.TemporaryDirectory() as temp, sync_playwright() as automation:
        password = secrets.token_urlsafe(24)
        server = FeedbackServer(('127.0.0.1', 0), Path(temp) / 'security.sqlite3', password,
                                session_secret=secrets.token_urlsafe(48), retention_days=30)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        origin = f'http://127.0.0.1:{server.server_address[1]}'
        try:
            for executable in browsers:
                if not executable.exists():
                    report[executable.name] = {'skipped': 'browser not installed'}
                    continue
                browser = automation.chromium.launch(headless=True, executable_path=str(executable))
                context = browser.new_context(viewport={'width':1920, 'height':1080})
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                response = page.goto(origin, wait_until='networkidle')
                assert response.headers['cache-control'] == 'no-cache'
                assert "script-src 'self'" in response.headers['content-security-policy']
                for name in ['dashboard', 'dca', 'allocation', 'retirement']:
                    page.locator(f'[data-tab="{name}"]').click()
                    assert page.locator('#' + name).is_visible()
                assert page.locator('#rFinal').inner_text() != '—'
                page.locator('[data-tab="allocation"]').click()
                assert page.locator('#aComparison').count() == 0
                label = page.locator('.etf-target-label').bounding_box()
                button = page.locator('#openEtfPerformance').bounding_box()
                assert abs(label['y'] + label['height']/2 - button['y'] - button['height']/2) < 2
                page.locator('#openEtfPerformance').click()
                assert page.locator('#etfPerformanceDialog').is_visible()
                page.locator('#closeEtfPerformance').click()
                for width in [320, 390, 768, 1366, 1920]:
                    page.set_viewport_size({'width':width, 'height':1080})
                    for name in ['allocation', 'retirement']:
                        page.locator(f'[data-tab="{name}"]').click()
                        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                page.locator('[data-tab="feedback"]').click()
                payload = '<img src=x onerror="window.feedbackXSS=1">'
                page.locator('#feedbackNickname').fill('보안 검증')
                page.locator('#feedbackTitle').fill(executable.name + ' 보안 테스트')
                page.locator('#feedbackContent').fill(payload)
                page.locator('#feedbackConsent').check()
                page.locator('#feedbackSubmit').click()
                page.locator('.feedback-item').first.wait_for()
                assert page.get_by_text(payload, exact=True).is_visible()
                assert page.locator('.feedback-content img').count() == 0
                assert page.evaluate('window.feedbackXSS===undefined')
                page.locator('.feedback-admin summary').click()
                page.locator('#feedbackPassword').fill(password)
                page.locator('#feedbackLoginButton').click()
                page.locator('#feedbackCleanup').wait_for(state='visible')
                with server.connect() as db:
                    db.execute("INSERT INTO requests(nickname,title,message,created_at,delete_hash) VALUES(?,?,?,?,?)",
                               ('오래된 글', '정리 대상', '임시 데이터', '2020-01-01T00:00:00+00:00', 'unused'))
                page.once('dialog', lambda dialog: dialog.accept())
                page.locator('#feedbackCleanup').click()
                page.get_by_text('1건을 정리했습니다.', exact=True).wait_for()
                with server.connect() as db:
                    assert db.execute("SELECT COUNT(*) FROM requests WHERE title='정리 대상'").fetchone()[0] == 0
                page.locator('#feedbackAdminLogout').click()
                page.locator('#feedbackAdminLogin').wait_for(state='visible')
                assert page.locator('#feedbackCleanup').is_hidden()
                assert not errors, errors
                report[executable.name] = {'csp':'enforced', 'widths':[320,390,768,1366,1920],
                    'xss':'safe text', 'adminCleanup':'passed', 'errors':errors}
                context.close()
                browser.close()
        finally:
            server.shutdown()
            server.server_close()
            thread.join()
    output = ROOT / '.artifacts/v1.2.3/security-browser-results.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()
