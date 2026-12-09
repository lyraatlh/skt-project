# PilihKarya Edge–Cloud (v2)

Dua laptop, masing-masing dua service. Semua berjalan dengan Docker Compose.

| Laptop | Service | Port | Tugas |
|---|---|---|---|
| A (Edge) | `edge-api` | 8080 | Bilik suara, validasi suara, simpan ke buffer (`PENDING_SYNC`) |
| A (Edge) | `edge-forwarder` | - | Kirim buffer ke Laptop B dengan token, ulangi sampai berhasil |
| B (Cloud) | `cloud-receiver` | 9090 | Terima suara (wajib token), validasi ulang, simpan, tolak duplikat |
| B (Cloud) | `cloud-board` | 9091 | Hitung rekap, papan hasil, buka/tutup pemungutan |

Alur satu suara: `bilik -> edge-api (validasi + buffer) -> edge-forwarder --X-Vote-Token--> cloud-receiver (simpan) -> cloud-board (hitung)`.

## Konfigurasi (file .env, tidak ditulis di kode)

Di tiap laptop: salin `.env.example` menjadi `.env`, lalu isi.

- Laptop A: `CLOUD_API_URL=http://<IP-Laptop-B>:9090` dan `SHARED_TOKEN=...`
- Laptop B: `SHARED_TOKEN=...` (harus sama dengan Laptop A)

## Menjalankan

Laptop B dulu, baru Laptop A:

```sh
docker compose up -d --build     # di laptop-2-cloud, lalu di laptop-1-edge
docker compose logs -f           # lihat log
docker compose down -v           # berhenti + HAPUS semua data (reset)
```

- Bilik suara: `http://<IP-Laptop-A>:8080/bilik`
- Papan hasil: `http://<IP-Laptop-B>:9091/papan`
- Dokumentasi API: `/docs` pada port 8080, 9090, dan 9091

## API

- Edge (8080): `GET /api/edge/health`, `POST /api/edge/vote`, `GET /api/edge/transactions`, `POST /api/edge/simulate-partition`
- Cloud receiver (9090): `GET /api/cloud/health`, `POST /api/cloud/votes` (header `X-Vote-Token`; tanpa token benar -> HTTP 401)
- Cloud board (9091): `GET /api/cloud/results`, `GET /api/cloud/ballots`, `POST /api/cloud/toggle-poll`, `GET /papan`

Purwarupa LAN untuk demonstrasi, bukan platform pemilu publik.
