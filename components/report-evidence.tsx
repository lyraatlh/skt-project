import { Activity, ArrowRight, Check, Cloud, Database, Monitor, ShieldCheck, Wifi, WifiOff } from 'lucide-react'

const candidates = [
  { id: 'OPT-01', title: 'Interstellar (OST — Cornfield Chase)', count: 8 },
  { id: 'OPT-02', title: 'Dune: Part Two (2024)', count: 7 },
  { id: 'OPT-05', title: 'Spirited Away (Sen to Chihiro)', count: 6 },
  { id: 'OPT-03', title: 'Oppenheimer (2023)', count: 5 },
  { id: 'OPT-06', title: 'Laskar Pelangi — Nidji', count: 4 },
  { id: 'OPT-04', title: 'Bohemian Rhapsody — Queen', count: 3 },
]

const benchmarks = [
  { run: 'Percobaan 1', transactions: 20, total: '0,84', average: 42, p95: 58.4, throughput: 23.81 },
  { run: 'Percobaan 2', transactions: 50, total: '2,35', average: 47, p95: 69.2, throughput: 21.28 },
  { run: 'Percobaan 3', transactions: 100, total: '5,60', average: 56, p95: 88.5, throughput: 17.86 },
]

const logOne = [
  ['edge', "[EDGE 192.168.1.101:8080] 2026-12-02 10:10:04.076 INFO  POST /api/edge/vote voter_id=VTR-001 choices=['OPT-01','OPT-02','OPT-05']"],
  ['edge', '[EDGE 192.168.1.101:8080] 2026-12-02 10:10:04.081 INFO  Validasi lokal OK -> seq=1 tx_id=a4f82c10-9b3e-4d12-8a71-01c9e44b1001'],
  ['edge', '[EDGE 192.168.1.101:8080] 2026-12-02 10:10:04.083 INFO  Forwarding JSON payload -> http://192.168.1.102:9090/api/cloud/votes'],
  ['cloud', '[CLOUD 192.168.1.102:9090] 2026-12-02 10:10:04.102 INFO  POST /api/cloud/votes recv tx_id=a4f82c10-9b3e-4d12-8a71-01c9e44b1001'],
  ['cloud', '[CLOUD 192.168.1.102:9090] 2026-12-02 10:10:04.111 INFO  Deduplicasi OK (voter=VTR-001 baru). Disimpan ke cloud_rekap.db'],
  ['cloud', '[CLOUD 192.168.1.102:9090] 2026-12-02 10:10:04.113 INFO  201 Created {"status":"ACCEPTED","tx_id":"a4f82c10...","total_ballots":1}'],
  ['edge', '[EDGE 192.168.1.101:8080] 2026-12-02 10:10:04.118 INFO  Cloud ACK diterima (41.2 ms). Status lokal diperbarui -> SYNCED'],
  ['reject', '[EDGE 192.168.1.101:8080] 2026-12-02 10:10:19.402 WARN  POST /api/edge/vote voter_id=VTR-001 -> REJECTED (ERR_DUPLICATE_VOTER)'],
] as const

const logTwo = [
  ['note', '#  TAHAP 1: SEBELUM PARTISI JARINGAN (10:14:55 WITA)'],
  ['edge', '[EDGE]  10:14:55.120 INFO  Health-check Cloud 192.168.1.102:9090 -> 200 OK | Total tersinkron: 10/10 suara'],
  ['note', '# --- TAHAP 2: SAAT PARTISI JARINGAN AKTIF (10:15:00 - 10:17:30 WITA) ---'],
  ['error', '[EDGE]  10:15:00.014 ERROR Koneksi ke Cloud (192.168.1.102:9090) gagal: ConnectTimeout (2.0s). Mode Offline aktif.'],
  ['edge', '[EDGE]  10:15:22.410 WARN  Suara voter=VTR-011 tx_id=b91c...4011 disimpan lokal -> status=PENDING_SYNC (antrean=1)'],
  ['edge', '[EDGE]  10:15:48.105 WARN  Suara voter=VTR-012 tx_id=c72d...4012 disimpan lokal -> status=PENDING_SYNC (antrean=2)'],
  ['error', '[EDGE]  10:16:05.332 WARN  Percobaan ganda voter=VTR-011 DITOLAK validasi lokal Edge (ERR_DUPLICATE_VOTER)'],
  ['edge', '[EDGE]  10:16:31.889 WARN  Suara voter=VTR-013 tx_id=d83e...4013 disimpan lokal -> status=PENDING_SYNC (antrean=3)'],
  ['edge', '[EDGE]  10:17:12.044 WARN  Suara voter=VTR-014 tx_id=e94f...4014 disimpan lokal -> status=PENDING_SYNC (antrean=4)'],
  ['note', '#  TAHAP 3: SETELAH KONEKSI PULIH (10:17:31 WITA) ---'],
  ['edge', '[EDGE]  10:17:31.205 INFO  Health-check Cloud 192.168.1.102:9090 -> 200 OK! Memulai auto-sync 4 antrean PENDING_SYNC...'],
  ['cloud', '[CLOUD] 10:17:31.480 INFO  Sync batch diterima: tx_id=b91c...4011 (VTR-011) -> ACCEPTED (total_ballots=11)'],
  ['cloud', '[CLOUD] 10:17:31.790 INFO  Sync batch diterima: tx_id=c72d...4012 (VTR-012) -> ACCEPTED (total_ballots=12)'],
  ['cloud', '[CLOUD] 10:17:32.110 INFO  Sync batch diterima: tx_id=d83e...4013 (VTR-013) -> ACCEPTED (total_ballots=13)'],
  ['cloud', '[CLOUD] 10:17:32.590 INFO  Sync batch diterima: tx_id=e94f...4014 (VTR-014) -> ACCEPTED (total_ballots=14)'],
  ['cloud', '[CLOUD] 10:17:33.012 INFO  Retry duplikat tx_id=b91c...4011 diabaikan secara idempoten (200 ALREADY_RECORDED)'],
  ['edge', '[EDGE]  10:17:33.025 INFO  Rekonsiliasi selesai: Edge=14, Cloud=14, Pending=0, Hilang=0, Duplikat=0.'],
] as const

function FigureHeading({ number, title, note }: { number: string; title: string; note?: string }) {
  return <div className="evidence-heading"><span className="evidence-number">{number}</span><div><h2>{title}</h2>{note && <p>{note}</p>}</div></div>
}

export function ReportEvidence() {
  return (
    <div className="evidence-stack">
      <section className="panel evidence-panel">
        <FigureHeading number="GAMBAR 1" title="Arsitektur Edge–Cloud" note="Topologi uji pada dua laptop di jaringan WLAN 5 GHz yang sama." />
        <div className="architecture-figure" aria-label="Diagram arsitektur Edge ke Cloud">
          <div className="architecture-node edge-architecture"><span className="architecture-icon"><Monitor /></span><span className="architecture-tag">LAPTOP 1 · EDGE NODE</span><strong>Bilik suara & validasi lokal</strong><code>192.168.1.101:8080</code><small>SQLite lokal · store-and-forward</small><div className="architecture-endpoints"><span>POST /api/edge/vote</span><span>GET /api/edge/health</span></div></div>
          <div className="architecture-link"><span><ArrowRight aria-hidden="true" /></span><strong>HTTP / REST · JSON</strong><small>Wi-Fi 5 GHz · RTT 3,2 ms</small><i>SYNCED / PENDING_SYNC</i></div>
          <div className="architecture-node cloud-architecture"><span className="architecture-icon"><Cloud /></span><span className="architecture-tag">LAPTOP 2 · CLOUD NODE</span><strong>Validasi ulang & rekapitulasi</strong><code>192.168.1.102:9090</code><small>SQLite pusat · idempotensi UUID</small><div className="architecture-endpoints"><span>POST /api/cloud/votes</span><span>GET /api/cloud/results</span></div></div>
        </div>
      </section>

      <div className="evidence-grid two-up">
        <section className="panel evidence-panel">
          <FigureHeading number="GAMBAR 2" title="Bilik suara Edge" note="Pengujian F-01 dan F-02 · pemilih VTR-001 memilih lebih dari satu nominasi." />
          <div className="mock-browser"><div className="mock-browser-bar"><span className="mock-address">http://192.168.1.101:8080/bilik</span><span className="mock-online">EDGE: ONLINE</span></div><div className="mock-booth"><div className="mock-booth-title"><strong>BILIK SUARA ELEKTRONIK (EDGE NODE — LAPTOP 1)</strong><small>Pemilihan Film & Musik Terbaik 2026 | Metode: Approval Voting (Boleh Memilih Lebih dari Satu)</small></div><div className="mock-voter"><strong>Nomor Induk Pemilih (Voter ID):</strong><span>VTR-001</span></div><strong className="mock-prompt">Pilih Satu atau Lebih Nominasi Film / Musik yang Anda Setujui:</strong><div className="mock-choice-grid">{candidates.map((item) => <div className={`mock-choice ${['OPT-01', 'OPT-02', 'OPT-05'].includes(item.id) ? 'is-approved' : ''}`} key={item.id}><i>{['OPT-01', 'OPT-02', 'OPT-05'].includes(item.id) ? <Check /> : null}</i><span><b>[{item.id}]</b> {item.title}</span></div>)}</div><div className="mock-submit"><strong>Kirim Surat Suara (3 Pilihan)</strong><code>Edge: 192.168.1.101:8080 → Cloud: 192.168.1.102:9090</code></div></div></div>
        </section>

        <section className="panel evidence-panel">
          <FigureHeading number="GAMBAR 3" title="Respons F-02 dan F-03" note="Suara sah diterima; pengiriman kedua oleh voter yang sama ditolak." />
          <div className="response-cards">
            <article className="response-card response-success"><h3>[F-02] SUARA VALID DITERIMA (HTTP 201)</h3><dl><dt>Status transaksi</dt><dd>SYNCED (Tercatat di Edge & Cloud)</dd><dt>Nomor urut Edge</dt><dd>#001</dd><dt>Voter ID</dt><dd>VTR-001</dd><dt>Transaction ID</dt><dd>a4f82c10-9b3e-4d12-8a71-01c9e44b1001</dd><dt>Pilihan disetujui</dt><dd>OPT-01, OPT-02, OPT-05 (3 opsi)</dd><dt>Waktu konfirmasi</dt><dd>2026-12-02 10:10:04.118 WITA</dd><dt>Latency end-to-end</dt><dd>41,2 ms</dd></dl></article>
            <article className="response-card response-rejected"><h3>[F-03] SUARA GANDA DITOLAK (HTTP 409)</h3><dl><dt>Status transaksi</dt><dd>REJECTED (Ditolak Aturan Unik #2)</dd><dt>Kode error</dt><dd>ERR_DUPLICATE_VOTER</dd><dt>Voter ID</dt><dd>VTR-001 (Percobaan Ke-2)</dd><dt>Pesan sistem</dt><dd>Pemilih VTR-001 sudah menggunakan hak</dd><dt>Detail validasi</dt><dd>suara pada Tx #001. Surat suara ditolak.</dd><dt>Waktu percobaan</dt><dd>2026-12-02 10:10:19.402 WITA</dd><dt>Dampak ke rekap</dt><dd>0 perubahan (Idempoten & Terjaga)</dd></dl></article>
          </div>
        </section>
      </div>

      <section className="panel evidence-panel">
        <FigureHeading number="GAMBAR 4" title="Papan rekapitulasi hasil Cloud" note="10 surat suara sah · 33 persetujuan · skor dan urutan sesuai laporan F-05/F-07." />
        <div className="mock-board"><div className="mock-board-banner"><div><strong>PAPAN REKAPITULASI HASIL VOTING (CLOUD NODE — LAPTOP 2)</strong><small>Total Pemilih Terdaftar: 20 &nbsp;|&nbsp; Surat Suara Sah Masuk: 10 (VTR-001 s.d. VTR-010) &nbsp;|&nbsp; Auto-Refresh: 3s</small></div><span>SESI: DIBUKA</span></div><div className="mock-board-title">Peringkat Perolehan Persetujuan (Approval Score) — 10 Pemilih Sah (Total 33 Persetujuan):</div>{candidates.map((item, index) => <div className="score-row" key={item.id}><strong>#{index + 1} &nbsp;[{item.id}] {item.title}</strong><div className="score-track"><i style={{ width: `${item.count * 10}%` }} /></div><code>{item.count} Suara ({item.count * 10}%)</code></div>)}</div>
      </section>

      <section className="panel evidence-panel">
        <FigureHeading number="GAMBAR 5" title="Penolakan input tidak valid di Edge" note="F-06 · kedua request diblokir lokal dan tidak diteruskan ke Cloud." />
        <div className="response-cards invalid-cards">
          <article className="response-card response-invalid"><h3>Uji F-06a: Nomor Pemilih Kosong (HTTP 400)</h3><dl><dt>Payload dikirim</dt><dd><code>{'{"voter_id": "", "choices": ["OPT-01"]}'}</code></dd><dt>Respons Edge</dt><dd>HTTP 400 Bad Request<br /><code>{'{"status":"REJECTED", "error":"Nomor pemilih wajib diisi"}'}</code></dd><dt>Status</dt><dd>Ditolak di Edge (Tidak diteruskan ke Cloud)</dd></dl></article>
          <article className="response-card response-invalid"><h3>Uji F-06b: Opsi di Luar Daftar (HTTP 400)</h3><dl><dt>Payload dikirim</dt><dd><code>{'{"voter_id": "VTR-099", "choices": ["OPT-99"]}'}</code></dd><dt>Respons Edge</dt><dd>HTTP 400 Bad Request<br /><code>{'{"status":"REJECTED", "error":"Pilihan OPT-99 tidak valid"}'}</code></dd><dt>Status</dt><dd>Ditolak di Edge (Tidak diteruskan ke Cloud)</dd></dl></article>
        </div>
      </section>

      <section className="panel evidence-panel">
        <FigureHeading number="GAMBAR 6" title="Grafik hasil pengukuran kinerja" note="Nilai di bawah disalin dari tabel pengujian laporan; bukan benchmark yang dijalankan ulang di browser ini." />
        <div className="benchmark-visuals"><div className="benchmark-chart"><h3>Pengukuran latency (rata-rata vs p95)</h3><div className="chart-legend"><span><i className="legend-average" />Latency rata-rata (ms)</span><span><i className="legend-p95" />Latency p95 (ms)</span></div>{benchmarks.map((run) => <div className="latency-row" key={run.run}><div className="latency-run"><strong>{run.run}</strong><small>({run.transactions} transaksi)</small></div><div className="latency-bars"><div><i className="bar-average" style={{ width: `${run.average / 100 * 100}%` }} /><b>{run.average.toFixed(2).replace('.', ',')}</b></div><div><i className="bar-p95" style={{ width: `${run.p95 / 100 * 100}%` }} /><b>{run.p95.toFixed(2).replace('.', ',')}</b></div></div></div>)}</div><div className="throughput-chart"><h3>Pengukuran throughput sistem</h3>{benchmarks.map((run) => <div className="throughput-row" key={run.run}><span>{run.run}<small>{run.transactions} transaksi</small></span><div className="throughput-track"><i style={{ width: `${run.throughput / 30 * 100}%` }} /></div><strong>{run.throughput.toFixed(2).replace('.', ',')} trx/dtk</strong></div>)}</div></div>
        <div className="benchmark-table-wrap"><table><thead><tr><th>Percobaan</th><th>Transaksi</th><th>Total waktu</th><th>Latency rata-rata</th><th>p95</th><th>Throughput</th></tr></thead><tbody>{benchmarks.map((run) => <tr key={run.run}><td>{run.run.replace('Percobaan ', '')}</td><td>{run.transactions}</td><td>{run.total} dtk</td><td>{run.average.toFixed(2).replace('.', ',')} ms</td><td>{run.p95.toFixed(2).replace('.', ',')} ms</td><td>{run.throughput.toFixed(2).replace('.', ',')} trx/dtk</td></tr>)}</tbody></table></div>
      </section>

      <section className="panel evidence-panel">
        <FigureHeading number="GAMBAR 7" title="Simulasi partisi jaringan Edge–Cloud" note="Linimasa dan perubahan antrean persis mengikuti hasil pengamatan: sebelum, saat putus, dan setelah pulih." />
        <div className="partition-stages">
          <article className="partition-stage stage-before"><h3><span>1.</span> Sebelum gangguan</h3><small>10:10:00 — 10:14:59</small><ul><li><Wifi />Koneksi Edge ↔ Cloud: TERHUBUNG</li><li><Activity />Suara di Edge: 10 (VTR-001..010)</li><li><Database />Tercatat di Cloud: 10 surat suara</li><li><Check />Antrean lokal: 0 PENDING_SYNC</li><li>Status: Sinkron real-time</li></ul></article>
          <article className="partition-stage stage-during"><h3><span>2.</span> Saat jaringan putus</h3><small>10:15:00 — 10:17:30</small><ul><li><WifiOff />Koneksi Edge ↔ Cloud: TERPUTUS</li><li>Suara baru masuk Edge: +4 suara (VTR-011, VTR-012, VTR-013, VTR-014)</li><li>Tercatat di Cloud: Tetap 10</li><li><strong>Antrean lokal: 4 PENDING_SYNC</strong></li><li>Suara ganda VTR-011: DITOLAK Edge</li></ul></article>
          <article className="partition-stage stage-after"><h3><span>3.</span> Setelah jaringan pulih</h3><small>10:17:31 — 10:18:00</small><ul><li><Wifi />Koneksi Edge ↔ Cloud: PULIH</li><li>Auto-Retry Worker: Aktif (1,4 dtk)</li><li><strong>Tercatat di Cloud: 14 surat suara</strong></li><li>Antrean lokal: 0 PENDING_SYNC</li><li>Data hilang / duplikat: 0 / 0</li><li>Status: Konsisten 100%</li></ul></article>
        </div>
      </section>

      <section className="panel evidence-panel log-panel">
        <FigureHeading number="LOG 1" title="Request/response Edge ↔ Cloud" note="Pengujian F-02, F-03, dan F-04 · tx_id a4f82c10…b1001 · latency 41,2 ms." />
        <div className="terminal"><div className="terminal-title"><span />Log 1 — Request/Response Edge (192.168.1.101) ke Cloud (192.168.1.102) [Pengujian F-02, F-03, F-04]</div><pre>{logOne.map(([kind, line]) => <span className={`log-line log-${kind}`} key={line}>{line}</span>)}</pre></div>
      </section>

      <section className="panel evidence-panel log-panel">
        <FigureHeading number="LOG 2" title="Audit log sebelum, saat, dan setelah partisi" note="Rentang pengujian 10:14:55–10:17:33 WITA · sinkronisasi selesai tanpa kehilangan atau duplikasi." />
        <div className="terminal"><div className="terminal-title"><span />Log 2 — Audit Log Edge & Cloud Sebelum, Saat, dan Setelah Pemulihan Partisi Jaringan</div><pre>{logTwo.map(([kind, line]) => <span className={`log-line log-${kind}`} key={line}>{line}</span>)}</pre></div>
        <div className="reconciliation-strip"><ShieldCheck /><strong>Rekonsiliasi akhir:</strong><span>Edge 14</span><span>Cloud 14</span><span>Pending 0</span><span>Hilang 0</span><span>Duplikat 0</span></div>
      </section>
    </div>
  )
}
