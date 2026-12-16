"""SQLite locally; durable Postgres on Vercel. All writes remain transactional."""
import sqlite3
import threading
from pathlib import Path

_initialized = set()
_init_lock = threading.Lock()

class HybridRow(dict):
    def __getitem__(self, key):
        return list(self.values())[key] if isinstance(key, int) else super().__getitem__(key)

def hybrid_rows(cursor):
    names = [column.name for column in cursor.description] if cursor.description else []
    return lambda values: HybridRow(zip(names, values))

class PostgresConnection:
    def __init__(self, url):
        import psycopg
        self.raw = psycopg.connect(url, connect_timeout=10, row_factory=hybrid_rows)
        try:
            with _init_lock:
                if url not in _initialized:
                    self.raw.execute('SELECT pg_advisory_xact_lock(734214091)')
                    self.raw.execute('CREATE SCHEMA IF NOT EXISTS clinicforge')
                    self.raw.execute('SET LOCAL search_path TO clinicforge')
                    migration = Path(__file__).with_name('migration_001_postgres.sql').read_text()
                    migration += Path(__file__).with_name('migration_002_accounts.sql').read_text()
                    for statement in migration.split(';'):
                        if statement.strip(): self.raw.execute(statement)
                    self.raw.commit()
                    _initialized.add(url)
            # Keep schema selection in the same transaction as all operations;
            # transaction-pooling proxies may switch connections after COMMIT.
            self.raw.execute('SET LOCAL search_path TO clinicforge')
        except BaseException:
            self.raw.close()
            raise

    def execute(self, sql, params=()):
        # SQLite's reserved writer transaction is represented by an application
        # advisory transaction lock. This serializes MVP commands across workers.
        if sql == 'BEGIN IMMEDIATE':
            return self.raw.execute('SELECT pg_advisory_xact_lock(734214092)')
        sql = sql.replace('?', '%s').replace('ORDER BY rowid DESC', "ORDER BY (state::jsonb->>'createdAt') DESC")
        return self.raw.execute(sql, params)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, traceback):
        try:
            if exc_type is None: self.raw.commit()
            else: self.raw.rollback()
        finally:
            self.raw.close()

class SQLiteConnection(sqlite3.Connection):
    def __exit__(self, exc_type, exc, traceback):
        try: return super().__exit__(exc_type, exc, traceback)
        finally: self.close()

def connect_database(path, url=None):
    if url:
        if not url.startswith(('postgres://', 'postgresql://')):
            raise RuntimeError('DATABASE_URL must use PostgreSQL.')
        return PostgresConnection(url)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path, timeout=20, factory=SQLiteConnection)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    db.executescript(Path(__file__).with_name('migration_001.sql').read_text())
    db.executescript(Path(__file__).with_name('migration_002_accounts.sql').read_text())
    return db
