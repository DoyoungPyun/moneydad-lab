"""Explicit non-destructive SQLite backup migration; stop the source server first.
Usage: python tools/migrate_database.py SOURCE DESTINATION
"""
import argparse
from pathlib import Path
import sqlite3
from contextlib import closing


def migrate(source, destination):
    source, destination = Path(source).resolve(), Path(destination).resolve()
    if not source.is_file() or destination.exists() or source == destination:
        raise ValueError('원본 DB를 확인하세요. 대상은 존재하지 않는 새 파일이어야 합니다.')
    destination.parent.mkdir(parents=True, exist_ok=True)
    # Reserve the destination atomically, never replace an existing DB.
    with destination.open('xb'):
        pass
    with closing(sqlite3.connect(source.as_uri() + '?mode=ro', uri=True)) as old:
        with closing(sqlite3.connect(destination)) as new:
            old.backup(new)
            if new.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                raise ValueError('DB 무결성 검증 실패')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    migrate(args.source, args.destination)
    print('DB 복사·무결성 검증 완료. 원본은 보존했습니다. DATABASE_PATH를 새 파일로 설정하세요.')
