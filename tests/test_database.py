from sqlalchemy import create_engine, inspect

import app.database.connection as connection


def test_init_db_creates_conversation_tables(monkeypatch):
    test_engine = create_engine("sqlite://")
    monkeypatch.setattr(connection, "engine", test_engine)

    connection.init_db()

    tables = set(inspect(test_engine).get_table_names())
    assert {"conversations", "conversation_messages"}.issubset(tables)
    test_engine.dispose()


def test_get_db_closes_session(monkeypatch):
    class FakeSession:
        closed = False

        def close(self):
            self.closed = True

    session = FakeSession()
    monkeypatch.setattr(connection, "SessionLocal", lambda: session)

    dependency = connection.get_db()
    assert next(dependency) is session

    try:
        next(dependency)
    except StopIteration:
        pass

    assert session.closed is True
