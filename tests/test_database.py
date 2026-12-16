"""Driver contract tests only: fake psycopg does not validate Postgres SQL execution."""
import sys
from types import SimpleNamespace
import pytest
from api import database


class RecordingConnection:
    def __init__(self):
        self.calls = []
        self.fail = None
    def execute(self, sql, params=()):
        self.calls.append(('execute', sql, params))
        if self.fail and self.fail in sql:
            raise RuntimeError('driver failure')
        return SimpleNamespace(fetchone=lambda: None)
    def commit(self): self.calls.append(('commit',))
    def rollback(self): self.calls.append(('rollback',))
    def close(self): self.calls.append(('close',))


@pytest.fixture
def driver(monkeypatch):
    raw = RecordingConnection()
    arguments = []
    def connect(url, **kwargs):
        arguments.append((url, kwargs))
        return raw
    monkeypatch.setitem(sys.modules, 'psycopg', SimpleNamespace(connect=connect))
    monkeypatch.setattr(database, '_initialized', set())
    return raw, arguments


def test_postgres_driver_initializes_schema_and_commits_before_commands(driver):
    raw, arguments = driver
    with database.connect_database('unused.sqlite3', 'postgresql://contract-only') as db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('SELECT state FROM encounters WHERE owner=? ORDER BY rowid DESC LIMIT 30', ('owner-token',))
    assert arguments[0][1]['connect_timeout'] == 10
    calls = [c[1] for c in raw.calls if c[0] == 'execute']
    assert 'SELECT pg_advisory_xact_lock(734214091)' in calls
    assert 'CREATE SCHEMA IF NOT EXISTS clinicforge' in calls
    assert any('CREATE TABLE' in sql and 'encounters' in sql for sql in calls)
    assert 'SELECT pg_advisory_xact_lock(734214092)' in calls
    assert ('execute', "SELECT state FROM encounters WHERE owner=%s ORDER BY (state::jsonb->>'createdAt') DESC LIMIT 30", ('owner-token',)) in raw.calls
    assert raw.calls[-2:] == [('commit',), ('close',)]


def test_failed_postgres_command_rolls_back_and_closes(driver):
    raw, _ = driver
    with pytest.raises(RuntimeError, match='driver failure'):
        with database.connect_database('unused', 'postgres://contract-only') as db:
            raw.fail = 'UPDATE encounters'
            db.execute('BEGIN IMMEDIATE')
            db.execute('UPDATE encounters SET state=? WHERE id=?', ('state', 'id'))
    assert raw.calls[-2:] == [('rollback',), ('close',)]


def test_failed_initialization_closes_and_does_not_cache_success(driver):
    raw, _ = driver
    raw.fail = 'CREATE SCHEMA'
    with pytest.raises(RuntimeError, match='driver failure'):
        database.connect_database('unused', 'postgres://contract-only')
    assert raw.calls[-1] == ('close',)
    assert 'postgres://contract-only' not in database._initialized


def test_initialized_database_still_sets_search_path_on_new_connection(driver):
    raw, _ = driver
    database._initialized.add('postgres://contract-only')
    with database.connect_database('unused', 'postgres://contract-only'):
        pass
    statements = [call[1] for call in raw.calls if call[0] == 'execute']
    assert statements == ['SET LOCAL search_path TO clinicforge']


def test_wrong_database_scheme_is_rejected_without_sqlite_fallback(tmp_path):
    target = tmp_path / 'do-not-create.sqlite3'
    with pytest.raises(RuntimeError, match='PostgreSQL'):
        database.connect_database(target, 'sqlite://unusable')
    assert not target.exists()


def test_hybrid_rows_preserve_named_and_numeric_column_reads():
    cursor = SimpleNamespace(description=[SimpleNamespace(name='state'), SimpleNamespace(name='owner')])
    row = database.hybrid_rows(cursor)(['saved-state', 'owner-token'])
    assert row['state'] == row[0] == 'saved-state'
    assert row['owner'] == row[1] == 'owner-token'


def test_hybrid_rows_tolerate_ddl_without_result_description():
    factory = database.hybrid_rows(SimpleNamespace(description=None))
    # DDL has no rows; row-factory initialization must still succeed.
    assert callable(factory)


def test_search_path_and_application_queries_share_transaction_for_poolers(driver):
    raw, _ = driver
    database._initialized.add('postgres://contract-only')
    with database.connect_database('unused', 'postgres://contract-only') as db:
        db.execute('SELECT id FROM sessions WHERE id=?', ('owner-token',))
    select_index = next(i for i, call in enumerate(raw.calls) if call[0] == 'execute' and 'SELECT id FROM sessions' in call[1])
    set_index = next(i for i, call in enumerate(raw.calls) if call == ('execute', 'SET LOCAL search_path TO clinicforge', ()))
    assert ('commit',) not in raw.calls[set_index:select_index]
