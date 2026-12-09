"""Service 1 di Laptop A: EDGE API. Menerima suara, memvalidasi, dan menyimpannya ke buffer (PENDING_SYNC).
Pengiriman ke Laptop B dilakukan service ke-2 (forwarder.py)."""
import asyncio
import json
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field
from starlette.requests import Request

<<<<<<< HEAD
from edge_common import CLOUD_URL, VALID_OPTIONS, VALID_VOTERS, audit, db, get_setting, initialize_db, write_tx
=======
from edge_common import CLOUD_URL, SHARED_TOKEN, VALID_OPTIONS, VALID_VOTERS, audit, db, get_setting, initialize_db, record_event, write_tx
>>>>>>> origin/aim

WAIT_FOR_FORWARDER_SECONDS = 3.0


class BallotInput(BaseModel):
    voter_id: str = Field(max_length=32)
    choices: list[str] = Field(min_length=1, max_length=6)


class PartitionInput(BaseModel):
    connected: bool


@asynccontextmanager
async def lifespan(_app: FastAPI):
    initialize_db()
    if not CLOUD_URL:
        audit("CONFIG_WARNING CLOUD_API_URL kosong; isi di file .env")
    yield


app = FastAPI(title="PilihKarya Edge API", version="2.0.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("WEB_ORIGINS", "*").split(","), allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
templates = Jinja2Templates(directory=str(Path(__file__).parent / "templates"))


@app.get("/bilik")
def voting_booth(request: Request):
    return templates.TemplateResponse(request=request, name="bilik.html", context={"options": sorted(VALID_OPTIONS)})


def normalize_voter_id(value: str) -> str:
    voter_id = value.strip().upper()
    if voter_id not in VALID_VOTERS:
        raise HTTPException(status_code=400, detail="Nomor pemilih tidak terdaftar. Gunakan roster VTR-001 sampai VTR-010.")
    return voter_id


async def cloud_poll_state() -> tuple[str, bool]:
    """Kembalikan (status Cloud, poll_open). Jika Cloud tak terjangkau, pakai status terakhir yang tersimpan."""
    with db() as conn:
        cloud_link = get_setting(conn, "cloud_link") == "1"
    if cloud_link and CLOUD_URL:
        try:
            async with httpx.AsyncClient(timeout=1.5) as client:
                response = await client.get(f"{CLOUD_URL}/api/cloud/health")
                response.raise_for_status()
                poll_open = bool(response.json().get("poll_open", True))
            with db() as conn:
                conn.execute("UPDATE edge_settings SET value=? WHERE key='poll_open'", ("1" if poll_open else "0",))
            return "ONLINE", poll_open
        except (httpx.HTTPError, ValueError):
            pass
    with db() as conn:
        return "OFFLINE", get_setting(conn, "poll_open") == "1"


@app.get("/api/edge/health")
async def health():
    cloud, poll_open = await cloud_poll_state()
    with db() as conn:
        counts = {row["status"]: row["count"] for row in conn.execute("SELECT status,COUNT(*) AS count FROM edge_transactions GROUP BY status")}
    return {"status": "ONLINE", "service": "edge-api", "cloud": cloud, "poll_open": poll_open,
            "pending_sync": counts.get("PENDING_SYNC", 0), "synced": counts.get("SYNCED", 0), "rejected": counts.get("REJECTED", 0)}


@app.post("/api/edge/simulate-partition")
def simulate_partition(settings: PartitionInput):
    with db() as conn:
        conn.execute("UPDATE edge_settings SET value=? WHERE key='cloud_link'", ("1" if settings.connected else "0",))
    audit(f"SIMULATED_PARTITION connected={settings.connected}")
    return {"cloud": "ONLINE" if settings.connected else "OFFLINE", "connected": settings.connected}


<<<<<<< HEAD
=======
@app.post("/api/edge/clock-test")
async def clock_test():
    """Run a Lamport round-trip without recording a ballot."""
    if not CLOUD_URL:
        raise HTTPException(status_code=503, detail="CLOUD_API_URL belum diatur.")
    if not SHARED_TOKEN:
        raise HTTPException(status_code=503, detail="SHARED_TOKEN belum diatur.")

    seq = time.time_ns() // 1_000_000
    lamport = record_event("kirim", seq=seq, send_to="cloud-api")
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.post(
                f"{CLOUD_URL}/api/cloud/clock",
                json={"seq": seq},
                headers={"X-Vote-Token": SHARED_TOKEN, "X-Lamport-Clock": str(lamport)},
            )
    except httpx.RequestError as error:
        audit(f"CLOCK_TEST_UNREACHABLE error={type(error).__name__}")
        raise HTTPException(status_code=502, detail="Cloud tidak dapat dijangkau untuk uji Lamport.") from error

    if not response.is_success:
        raise HTTPException(status_code=502, detail=f"Cloud menolak uji Lamport (HTTP {response.status_code}).")
    remote_lamport = response.headers.get("X-Lamport-Clock")
    if remote_lamport is None:
        raise HTTPException(status_code=502, detail="Cloud tidak mengembalikan X-Lamport-Clock.")
    record_event("terima", seq=seq, from_service="cloud-api", from_lamport=int(remote_lamport))
    return {"status": "OK", "seq": seq}


>>>>>>> origin/aim
async def wait_for_forwarder(tx_id: str) -> tuple[str, str | None]:
    deadline = time.monotonic() + WAIT_FOR_FORWARDER_SECONDS
    while True:
        with db() as conn:
            row = conn.execute("SELECT status,cloud_detail FROM edge_transactions WHERE transaction_id=?", (tx_id,)).fetchone()
        if row["status"] != "PENDING_SYNC" or time.monotonic() >= deadline:
            return row["status"], row["cloud_detail"]
        await asyncio.sleep(0.05)


@app.post("/api/edge/vote", status_code=201)
async def cast_vote(ballot: BallotInput):
    # 1. Validasi lokal: suara tidak sah langsung ditolak (kemampuan #4)
    voter_id = normalize_voter_id(ballot.voter_id)
    choices = list(dict.fromkeys(choice.strip().upper() for choice in ballot.choices))
    if not choices or not set(choices).issubset(VALID_OPTIONS):
        raise HTTPException(status_code=400, detail="Pilihan kandidat tidak valid.")
    cloud_status, poll_open = await cloud_poll_state()
    if not poll_open:
        raise HTTPException(status_code=403, detail="Pemungutan suara sedang ditutup.")

    # 2. Simpan ke buffer lokal (PENDING_SYNC). Cek duplikat + insert dibuat atomik.
    tx_id = str(uuid4())
    timestamp = datetime.now(timezone.utc).isoformat()
    with db() as conn, write_tx(conn):
        if conn.execute("SELECT 1 FROM edge_transactions WHERE voter_id=? AND status!='REJECTED'", (voter_id,)).fetchone():
            raise HTTPException(status_code=409, detail=f"Pemilih {voter_id} sudah menyerahkan suara.")
        edge_seq = conn.execute("SELECT COALESCE(MAX(edge_seq),0)+1 FROM edge_transactions").fetchone()[0]
        conn.execute("INSERT INTO edge_transactions(transaction_id,voter_id,choices_json,status,edge_seq,timestamp_edge,created_at) VALUES(?,?,?,'PENDING_SYNC',?,?,?)",
                     (tx_id, voter_id, json.dumps(choices), edge_seq, timestamp, timestamp))
    audit(f"QUEUED tx={tx_id} voter={voter_id} seq={edge_seq} choices={','.join(choices)}")

    # 3. Pengiriman dilakukan service forwarder. Tunggu sebentar agar pemilih langsung tahu hasilnya.
    with db() as conn:
        cloud_link = get_setting(conn, "cloud_link") == "1"
    if not cloud_link or cloud_status != "ONLINE":
        return {"status": "PENDING_SYNC", "transaction_id": tx_id, "edge_seq": edge_seq}
    status, detail = await wait_for_forwarder(tx_id)
    if status == "REJECTED":
        raise HTTPException(status_code=409, detail=detail or "Surat suara ditolak Cloud.")
    return {"status": status, "transaction_id": tx_id, "edge_seq": edge_seq}


@app.get("/api/edge/transactions")
def transactions():
    with db() as conn:
        rows = conn.execute("SELECT transaction_id,voter_id,choices_json,status,edge_seq,timestamp_edge,created_at,cloud_detail FROM edge_transactions ORDER BY edge_seq DESC").fetchall()
    return [{"transaction_id": r["transaction_id"], "voter_id": r["voter_id"], "choices": json.loads(r["choices_json"]), "status": r["status"],
             "edge_seq": r["edge_seq"], "timestamp_edge": r["timestamp_edge"], "created_at": r["created_at"], "cloud_detail": r["cloud_detail"]} for r in rows]
