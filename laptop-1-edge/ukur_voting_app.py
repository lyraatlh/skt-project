"""Benchmark up to 10 synthetic ballots against an isolated Edge/Cloud stack."""
import asyncio
import math
import os
import sys
import time

try:
    import httpx  # type: ignore[import-not-found]
except ImportError:
    print("Modul 'httpx' tidak ditemukan. Silakan instal dengan 'pip install httpx'.")
    raise

EDGE_URL = os.getenv("EDGE_TEST_URL", "http://localhost:8180").rstrip("/")
CLOUD_URL = os.getenv("CLOUD_TEST_URL", "").rstrip("/")
VOTERS = [f"VTR-{number:03d}" for number in range(1, 11)]


def percentile(values: list[float], percentile_value: int) -> float:
    ordered = sorted(values)
    index = max(0, math.ceil(percentile_value * len(ordered) / 100) - 1)
    return ordered[index]


async def run(count: int) -> int:
    if not 1 <= count <= len(VOTERS):
        raise SystemExit(f"Jumlah suara harus antara 1 dan {len(VOTERS)}.")
    if not CLOUD_URL:
        raise SystemExit("Set CLOUD_TEST_URL ke URL papan Cloud benchmark, misalnya http://192.168.137.1:9191.")

    timeout = httpx.Timeout(15.0)
    async with httpx.AsyncClient(timeout=timeout) as client:
        edge_health_response = await client.get(f"{EDGE_URL}/api/edge/health")
        edge_health_response.raise_for_status()
        edge_health = edge_health_response.json()

        cloud_results_response = await client.get(f"{CLOUD_URL}/api/cloud/results")
        cloud_results_response.raise_for_status()
        cloud_results = cloud_results_response.json()

        if cloud_results["total_ballots"] != 0 or any(
            edge_health[key] != 0 for key in ("pending_sync", "synced", "rejected")
        ):
            raise SystemExit(
                "Database benchmark tidak kosong. Pengujian dihentikan agar data tidak tercampur; "
                "gunakan project Compose benchmark baru."
            )
        if edge_health["cloud"] != "ONLINE" or not edge_health["poll_open"] or not cloud_results["poll_open"]:
            raise SystemExit("Edge dan Cloud harus online, dengan pemungutan suara terbuka.")

        invalid_response = await client.post(
            f"{EDGE_URL}/api/edge/vote",
            json={"voter_id": "VTR-INVALID", "choices": ["OPT-01"]},
        )
        if invalid_response.status_code != 400:
            raise SystemExit(
                f"Probe suara tidak sah seharusnya ditolak Edge dengan HTTP 400, "
                f"tetapi mendapat HTTP {invalid_response.status_code}."
            )

        selected_voters = VOTERS[:count]
        batch_started = time.perf_counter()

        async def submit(voter_id: str):
            started = time.perf_counter()
            try:
                response = await client.post(
                    f"{EDGE_URL}/api/edge/vote",
                    json={"voter_id": voter_id, "choices": ["OPT-01"]},
                )
            except httpx.RequestError:
                return voter_id, started, time.perf_counter(), None, {}
            try:
                body = response.json()
            except ValueError:
                body = {}
            return voter_id, started, time.perf_counter(), response.status_code, body

        submissions = await asyncio.gather(*(submit(voter_id) for voter_id in selected_voters))
        accepted_starts = {}
        rejected_valid = 0
        transport_failures = 0
        for voter_id, started, finished, status_code, body in submissions:
            if status_code is None:
                transport_failures += 1
                continue
            if status_code not in (200, 201):
                rejected_valid += 1
                continue
            if not body.get("transaction_id"):
                raise SystemExit(f"Edge tidak mengembalikan transaction_id untuk {voter_id}.")
            accepted_starts[voter_id] = started

        deadline = time.perf_counter() + 60
        arrival_times = {}
        cloud_voters = set()
        while len(arrival_times) < len(accepted_starts) and time.perf_counter() < deadline:
            ballots_response = await client.get(f"{CLOUD_URL}/api/cloud/ballots")
            ballots_response.raise_for_status()
            observed_at = time.perf_counter()
            cloud_voters = {ballot["voter_id"] for ballot in ballots_response.json()}
            for voter_id in accepted_starts:
                if voter_id in cloud_voters:
                    arrival_times.setdefault(voter_id, observed_at)
            await asyncio.sleep(0.05)

        arrived = [voter_id for voter_id in accepted_starts if voter_id in cloud_voters]
        missing = [voter_id for voter_id in accepted_starts if voter_id not in cloud_voters]
        latencies = [
            (arrival_times[voter_id] - started) * 1000
            for voter_id, started in accepted_starts.items()
            if voter_id in arrival_times
        ]
        completed_at = max(arrival_times.values(), default=batch_started)
        elapsed = max(completed_at - batch_started, 0.001)
        throughput = len(arrived) / elapsed

        print(f"Suara valid dikirim Edge      : {len(submissions)}")
        print(f"Suara valid diterima Edge     : {len(accepted_starts)}/{len(submissions)}")
        print(f"Suara sampai di Cloud         : {len(arrived)}/{len(submissions)}")
        print(f"Suara tidak sah ditolak Edge  : 1/1 (HTTP 400)")
        print(f"Suara valid ditolak Edge      : {rejected_valid}")
        print(f"Kegagalan koneksi saat kirim  : {transport_failures}")
        print(f"Throughput sampai Cloud       : {throughput:.2f} suara/detik")
        if latencies:
            print(
                f"Latensi Edge -> Cloud         : p50 {percentile(latencies, 50):.1f} ms | "
                f"p95 {percentile(latencies, 95):.1f} ms"
            )
        else:
            print("Latensi Edge -> Cloud         : tidak tersedia")
        if missing:
            print("Belum sampai di Cloud          : " + ", ".join(missing))
            return 1
        return int(bool(rejected_valid or transport_failures))


if __name__ == "__main__":
    if len(sys.argv) > 2:
        raise SystemExit("Pemakaian: python ukur_voting_app.py [jumlah 1-10]")
    try:
        requested = int(sys.argv[1]) if len(sys.argv) == 2 else 10
    except ValueError:
        raise SystemExit("Jumlah suara harus berupa angka.")
    raise SystemExit(asyncio.run(run(requested)))