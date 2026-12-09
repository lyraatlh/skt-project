"""Service 2 di Laptop A: FORWARDER. Membaca buffer (PENDING_SYNC) dan mengirimnya ke Laptop B dengan token.
Kiriman diulang sampai berhasil; transaction_id yang sama membuat Cloud menghitungnya hanya sekali."""
import asyncio
import json

import httpx

<<<<<<< HEAD
from edge_common import CLOUD_URL, POLL_SECONDS, RETRY_SECONDS, SHARED_TOKEN, audit, db, get_setting, initialize_db
=======
from edge_common import CLOUD_URL, POLL_SECONDS, RETRY_SECONDS, SHARED_TOKEN, audit, db, get_setting, initialize_db, record_event
>>>>>>> origin/aim


def detail_of(response: httpx.Response) -> str:
    try:
        return str(response.json().get("detail", response.text))[:500]
    except ValueError:
        return response.text[:500]


async def send(client: httpx.AsyncClient, ballot) -> bool:
    """True = lanjut ke suara berikutnya; False = berhenti dulu dan coba lagi nanti."""
    tx = ballot["transaction_id"]
    payload = {"transaction_id": tx, "voter_id": ballot["voter_id"], "choices": json.loads(ballot["choices_json"]),
               "timestamp_edge": ballot["timestamp_edge"], "edge_seq": ballot["edge_seq"]}
<<<<<<< HEAD
    try:
        response = await client.post(f"{CLOUD_URL}/api/cloud/votes", json=payload, headers={"X-Vote-Token": SHARED_TOKEN})
    except httpx.RequestError as error:
        audit(f"CLOUD_UNREACHABLE tx={tx} error={type(error).__name__}")
        return False
=======
    lamport = record_event("kirim", seq=ballot["edge_seq"], send_to="cloud-api")
    try:
        response = await client.post(
            f"{CLOUD_URL}/api/cloud/votes",
            json=payload,
            headers={"X-Vote-Token": SHARED_TOKEN, "X-Lamport-Clock": str(lamport)},
        )
    except httpx.RequestError as error:
        audit(f"CLOUD_UNREACHABLE tx={tx} error={type(error).__name__}")
        return False
    remote_lamport = response.headers.get("X-Lamport-Clock")
    if remote_lamport is not None:
        record_event("terima", seq=ballot["edge_seq"], from_service="cloud-api", from_lamport=int(remote_lamport))
>>>>>>> origin/aim
    code = response.status_code
    if code in (200, 201):
        with db() as conn:
            conn.execute("UPDATE edge_transactions SET status='SYNCED',cloud_detail=? WHERE transaction_id=?", (response.json().get("status", "SYNCED"), tx))
        audit(f"SYNCED tx={tx} response={code}")
        return True
    if code in (400, 409, 422):
        with db() as conn:
            conn.execute("UPDATE edge_transactions SET status='REJECTED',cloud_detail=? WHERE transaction_id=?", (detail_of(response), tx))
        audit(f"REJECTED_BY_CLOUD tx={tx} response={code} detail={detail_of(response)[:120]}")
        return True
    audit(f"RETRY_LATER tx={tx} response={code}" + (" (token ditolak Cloud: cek SHARED_TOKEN)" if code == 401 else ""))
    return False


async def main():
    initialize_db()
    audit(f"FORWARDER_STARTED cloud={CLOUD_URL or '(CLOUD_API_URL kosong)'}")
    async with httpx.AsyncClient(timeout=2.0) as client:
        while True:
            delay = POLL_SECONDS
            with db() as conn:
                linked = get_setting(conn, "cloud_link") == "1"
                pending = conn.execute("SELECT * FROM edge_transactions WHERE status='PENDING_SYNC' ORDER BY edge_seq").fetchall() if linked else []
            if CLOUD_URL:
                for ballot in pending:
                    if not await send(client, ballot):
                        delay = RETRY_SECONDS
                        break
            await asyncio.sleep(delay)


if __name__ == "__main__":
    asyncio.run(main())
