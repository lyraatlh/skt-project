"""Kode bersama untuk dua service Edge (Laptop A): api dan forwarder."""
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(os.getenv("EDGE_DATA_DIR", "data"))
LOG_DIR = Path(os.getenv("EDGE_LOG_DIR", "logs"))
DB_PATH = DATA_DIR / "edge_votes.db"
# Alamat Laptop B dibaca dari file pengaturan (.env), tidak ditulis di dalam kode.
CLOUD_URL = os.getenv("CLOUD_API_URL", "").rstrip("/")
SHARED_TOKEN = os.getenv("SHARED_TOKEN", "")
VALID_OPTIONS = {f"OPT-{n:02d}" for n in range(1, 7)}
VALID_VOTERS = {f"VTR-{n:03d}" for n in range(1, 11)}
POLL_SECONDS = float(os.getenv("FORWARDER_POLL_SECONDS", "0.2"))
RETRY_SECONDS = float(os.getenv("FORWARDER_RETRY_SECONDS", "3"))


@contextmanager
def db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


@contextmanager
def write_tx(conn):
    conn.execute("BEGIN IMMEDIATE")
    try:
        yield
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    else:
        conn.execute("COMMIT")


def initialize_db():
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with db() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("""CREATE TABLE IF NOT EXISTS edge_transactions (
            transaction_id TEXT PRIMARY KEY,
            voter_id TEXT NOT NULL,
            choices_json TEXT NOT NULL,
            status TEXT NOT NULL,
            edge_seq INTEGER NOT NULL UNIQUE,
            timestamp_edge TEXT NOT NULL,
            created_at TEXT NOT NULL,
            cloud_detail TEXT
        )""")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_edge_voter ON edge_transactions(voter_id, status)")
        conn.execute("CREATE TABLE IF NOT EXISTS edge_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        conn.execute("INSERT OR IGNORE INTO edge_settings(key,value) VALUES('poll_open','1')")
        conn.execute("INSERT OR IGNORE INTO edge_settings(key,value) VALUES('cloud_link','1')")


def get_setting(conn, key: str, default: str = "1") -> str:
    row = conn.execute("SELECT value FROM edge_settings WHERE key=?", (key,)).fetchone()
    return row[0] if row else default


def audit(message: str):
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with (LOG_DIR / "edge_audit.log").open("a", encoding="utf-8") as log:
        log.write(f"{datetime.now(timezone.utc).isoformat()} {message}\n")
