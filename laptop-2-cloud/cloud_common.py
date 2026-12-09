"""Kode bersama untuk dua service Cloud (Laptop B): receiver dan board."""
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

DATA_DIR = Path(os.getenv("CLOUD_DATA_DIR", "data"))
LOG_DIR = Path(os.getenv("CLOUD_LOG_DIR", "logs"))
DB_PATH = DATA_DIR / "cloud_rekap.db"
VALID_OPTIONS = {f"OPT-{n:02d}" for n in range(1, 7)}
VALID_VOTERS = {f"VTR-{n:03d}" for n in range(1, 11)}


@contextmanager
def db():
    """Koneksi SQLite (autocommit). Transaksi eksplisit lewat write_tx()."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


@contextmanager
def write_tx(conn):
    """BEGIN IMMEDIATE: cek-lalu-tulis menjadi atomik walau ada request paralel."""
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
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS cloud_ballots (
                transaction_id TEXT PRIMARY KEY,
                voter_id TEXT NOT NULL UNIQUE,
                choices_json TEXT NOT NULL,
                timestamp_edge TEXT NOT NULL,
                edge_seq INTEGER,
                received_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS cloud_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            INSERT OR IGNORE INTO cloud_settings(key, value) VALUES ('poll_open', '1');
        """)


def audit(message: str):
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    with (LOG_DIR / "cloud_audit.log").open("a", encoding="utf-8") as log:
        log.write(f"{datetime.now(timezone.utc).isoformat()} {message}\n")


def normalize_voter_id(voter_id: str) -> str:
    from fastapi import HTTPException
    normalized = voter_id.strip().upper()
    if normalized not in VALID_VOTERS:
        raise HTTPException(status_code=400, detail="Nomor pemilih tidak terdaftar. Gunakan roster VTR-001 sampai VTR-010.")
    return normalized


def read_health(service: str):
    with db() as conn:
        poll_open = conn.execute("SELECT value FROM cloud_settings WHERE key='poll_open'").fetchone()[0] == "1"
        total = conn.execute("SELECT COUNT(*) FROM cloud_ballots").fetchone()[0]
    return {"status": "ONLINE", "service": service, "poll_open": poll_open, "total_ballots": total}
