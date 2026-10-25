"""Build an allowlisted source ZIP. Never include operational DBs or secrets."""
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def build(destination=None):
    destination = destination or ROOT / 'dist' / 'MoneyDad_LAB_FREE_v1.2.3.zip'
    destination.parent.mkdir(parents=True, exist_ok=True)
    files = [ROOT / name for name in ('server.py', '실행하기.bat', 'README.md', '.env.example',
                                     'DEPLOYMENT.md', 'RELEASE_CHECKLIST.md', 'TEST_REPORT_v1.2.3.md',
                                     '변경내역_v1.2.3.md', 'ASSET_LICENSE_REVIEW.md')]
    for directory, extensions in [('static', {'.html', '.css', '.js', '.png'}),
                                  ('tests', {'.py', '.js'}), ('tools', {'.py'}), ('deploy', {'.example'})]:
        files += [p for p in (ROOT / directory).glob('*') if p.is_file() and p.suffix in extensions]
    with zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED) as archive:
        for path in sorted(files):
            archive.write(path, path.relative_to(ROOT))
    return destination


if __name__ == '__main__':
    print(build())
