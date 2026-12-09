'use client'

import { useMemo, useState } from 'react'
import { ReportEvidence } from '@/components/report-evidence'
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Database,
  Film,
  FileText,
  LayoutDashboard,
  Menu,
  MoreHorizontal,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  TicketCheck,
  Vote,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react'
import { useEffect } from 'react'

type Ballot = {
  id: string
  voterId: string
  choices: string[]
  status: 'SYNCED' | 'PENDING_SYNC' | 'REJECTED'
  time: string
}

type EdgeTransaction = {
  transaction_id: string
  voter_id: string
  choices: string[]
  status: Ballot['status']
  created_at: string
}

const EDGE_API = process.env.NEXT_PUBLIC_EDGE_API_URL || 'http://localhost:8080'
const CLOUD_API = process.env.NEXT_PUBLIC_CLOUD_API_URL || 'http://localhost:9091'

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...options })
  const body = await response.json().catch(() => null)
  if (!response.ok) throw new Error(body?.detail || 'Permintaan ke layanan gagal.')
  if (body === null) throw new Error('Layanan mengirim respons yang tidak valid.')
  return body as T
}

type View = 'overview' | 'booth' | 'activity' | 'evidence'

const candidates = [
  { id: 'OPT-01', title: 'Nominasi 01', subtitle: 'Film / musik' },
  { id: 'OPT-02', title: 'Nominasi 02', subtitle: 'Film / musik' },
  { id: 'OPT-03', title: 'Nominasi 03', subtitle: 'Film / musik' },
  { id: 'OPT-04', title: 'Nominasi 04', subtitle: 'Film / musik' },
  { id: 'OPT-05', title: 'Nominasi 05', subtitle: 'Film / musik' },
  { id: 'OPT-06', title: 'Nominasi 06', subtitle: 'Film / musik' },
]

const reportScenario = [
  ['OPT-01', 'OPT-02', 'OPT-05'],
  ['OPT-01', 'OPT-02', 'OPT-03', 'OPT-04'],
  ['OPT-01', 'OPT-02', 'OPT-03', 'OPT-04'],
  ['OPT-01', 'OPT-02', 'OPT-03', 'OPT-04'],
  ['OPT-01', 'OPT-02', 'OPT-03'],
  ['OPT-01', 'OPT-05', 'OPT-06'],
  ['OPT-01', 'OPT-02', 'OPT-03'],
  ['OPT-04', 'OPT-05', 'OPT-06'],
  ['OPT-01', 'OPT-02', 'OPT-03'],
  ['OPT-04', 'OPT-05', 'OPT-06'],
]

export function VotingDashboard() {
  const [view, setView] = useState<View>('overview')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [pollOpen, setPollOpen] = useState(true)
  const [cloudOnline, setCloudOnline] = useState(true)
  const [edgeOnline, setEdgeOnline] = useState(true)
  const [loading, setLoading] = useState(true)
  const [runningScenario, setRunningScenario] = useState(false)
  const [ballots, setBallots] = useState<Ballot[]>([])
  const [voterId, setVoterId] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [lastSync, setLastSync] = useState('Baru saja')
  const [now, setNow] = useState('')

  async function refreshData() {
    try {
      const [edgeHealth, cloudResults, edgeTransactions] = await Promise.all([
        requestJson<{ status: string; cloud: string; poll_open: boolean }>(`${EDGE_API}/api/edge/health`),
        requestJson<{ poll_open: boolean; total_ballots: number; total_approvals: number; scores: Record<string, number> }>(`${CLOUD_API}/api/cloud/results`),
        requestJson<EdgeTransaction[]>(`${EDGE_API}/api/edge/transactions`),
      ])
      setEdgeOnline(edgeHealth.status === 'ONLINE')
      setCloudOnline(edgeHealth.cloud === 'ONLINE')
      setPollOpen(cloudResults.poll_open)
      setBallots(edgeTransactions.map((transaction) => ({
        id: transaction.transaction_id,
        voterId: transaction.voter_id,
        choices: transaction.choices,
        status: transaction.status,
        time: new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(transaction.created_at)),
      })))
      setLastSync('Baru saja')
      setLoading(false)
    } catch {
      setEdgeOnline(false)
      setCloudOnline(false)
      setLoading(false)
    }
  }

  useEffect(() => {
    const update = () => setNow(new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeStyle: 'short' }).format(new Date()))
    update()
    void refreshData()
    const timer = window.setInterval(() => { update(); void refreshData() }, 3_000)
    return () => window.clearInterval(timer)
  }, [])

  const syncedBallots = ballots.filter((ballot) => ballot.status === 'SYNCED')
  const pendingBallots = ballots.filter((ballot) => ballot.status === 'PENDING_SYNC')
  const approvals = useMemo(() => candidates.map((candidate) => ({ ...candidate, count: syncedBallots.filter((ballot) => ballot.choices.includes(candidate.id)).length })), [ballots])
  const totalApprovals = syncedBallots.reduce((sum, ballot) => sum + ballot.choices.length, 0)
  const activityRows = [...ballots].reverse().filter((ballot) => `${ballot.voterId} ${ballot.id} ${ballot.status}`.toLowerCase().includes(searchTerm.toLowerCase()))

  async function submitBallot(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalizedId = voterId.trim().toUpperCase()
    if (!selected.length) return setFeedback({ kind: 'error', text: 'Pilih minimal satu kandidat untuk melanjutkan.' })
    try {
      const result = await requestJson<{ status: 'SYNCED' | 'PENDING_SYNC'; transaction_id: string }>(`${EDGE_API}/api/edge/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voter_id: normalizedId, choices: [...new Set(selected)] }),
      })
      setFeedback({ kind: 'success', text: result.status === 'SYNCED' ? `Suara diterima Cloud · ${result.transaction_id}` : `Suara tersimpan di antrean Edge · ${result.transaction_id}` })
      setVoterId('')
      setSelected([])
      await refreshData()
    } catch (error) {
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Layanan Edge tidak dapat dijangkau.' })
    }
  }

  async function setNetwork(online: boolean) {
    try {
      const before = pendingBallots.length
      await requestJson(`${EDGE_API}/api/edge/simulate-partition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connected: online }),
      })
      await refreshData()
      setFeedback({ kind: 'success', text: online ? (before ? `${before} suara masuk antrean sinkronisasi; Edge mengirim ulang ke Cloud.` : 'Koneksi Edge–Cloud pulih.') : 'Partisi jaringan aktif. Edge tetap menerima suara dan menyimpannya sebagai PENDING_SYNC.' })
    } catch (error) {
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Status jaringan tidak dapat diubah.' })
    }
  }

  async function runReportScenario() {
    if (ballots.length || !pollOpen || !cloudOnline) {
      setFeedback({ kind: 'error', text: 'Skenario laporan hanya bisa dijalankan saat data masih kosong, Cloud tersambung, dan pemungutan dibuka.' })
      return
    }
    setRunningScenario(true)
    try {
      for (const [index, choices] of reportScenario.entries()) {
        await requestJson(`${EDGE_API}/api/edge/vote`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ voter_id: `VTR-${String(index + 1).padStart(3, '0')}`, choices }),
        })
      }
      const duplicate = await fetch(`${EDGE_API}/api/edge/vote`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voter_id: 'VTR-001', choices: ['OPT-01', 'OPT-02'] }),
      })
      const invalidVoter = await fetch(`${EDGE_API}/api/edge/vote`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voter_id: '', choices: ['OPT-01'] }),
      })
      const invalidOption = await fetch(`${EDGE_API}/api/edge/vote`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ voter_id: 'VTR-010', choices: ['OPT-99'] }),
      })
      await refreshData()
      const checksPassed = duplicate.status === 409 && invalidVoter.status === 400 && invalidOption.status === 400
      setFeedback({ kind: checksPassed ? 'success' : 'error', text: `Skenario laporan selesai: ${reportScenario.length} suara sah di Cloud; F-03 duplikasi HTTP ${duplicate.status}; F-06 pemilih kosong HTTP ${invalidVoter.status} dan opsi tidak valid HTTP ${invalidOption.status}.` })
    } catch (error) {
      await refreshData()
      setFeedback({ kind: 'error', text: `Skenario berhenti sebelum lengkap: ${error instanceof Error ? error.message : 'Layanan tidak tersedia.'} Periksa data Edge/Cloud sebelum mencoba ulang.` })
    } finally {
      setRunningScenario(false)
    }
  }

  async function resetDemo() {
    await refreshData()
    setFeedback({ kind: 'success', text: 'Data diperbarui dari layanan Edge dan Cloud. Transaksi tersimpan tidak dihapus.' })
  }

  async function togglePoll() {
    try {
      await requestJson(`${CLOUD_API}/api/cloud/toggle-poll`, { method: 'POST' })
      await refreshData()
      setFeedback({ kind: 'success', text: `Pemungutan ${pollOpen ? 'ditutup' : 'dibuka'} pada Cloud.` })
    } catch (error) {
      setFeedback({ kind: 'error', text: error instanceof Error ? error.message : 'Status pemungutan gagal diubah.' })
    }
  }

  const navItems: { key: View; label: string; icon: typeof LayoutDashboard }[] = [
    { key: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
    { key: 'booth', label: 'Bilik suara', icon: Vote },
    { key: 'activity', label: 'Aktivitas', icon: Activity },
    { key: 'evidence', label: 'Bukti uji', icon: FileText },
  ]

  return (
    <main className="app-shell">
      {mobileNavOpen && <button className="mobile-scrim" aria-label="Tutup navigasi" onClick={() => setMobileNavOpen(false)} />}
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <a className="brand" href="#ringkasan" onClick={() => setView('overview')} aria-label="PilihKarya, halaman ringkasan">
          <span className="brand-mark"><Vote size={20} strokeWidth={2.4} /></span>
          <span className="brand-name">pilih<span>karya</span></span>
          <span className="brand-badge">LAB</span>
        </a>
        <div className="workspace-picker">
          <span className="workspace-icon"><Film size={17} /></span>
          <span className="workspace-text"><strong>Film &amp; Musik Terbaik</strong><small>Approval voting · 2026</small></span>
          <ChevronDown size={15} className="workspace-chevron" />
        </div>
        <div className="nav-label">MENU UTAMA</div>
        <nav className="side-nav" aria-label="Navigasi utama">
          {navItems.map(({ key, label, icon: Icon }) => (
            <button key={key} className={`nav-item ${view === key ? 'nav-active' : ''}`} onClick={() => { setView(key); setMobileNavOpen(false) }} aria-current={view === key ? 'page' : undefined}>
              <Icon size={18} strokeWidth={1.9} /><span>{label}</span>
              {key === 'activity' && pendingBallots.length > 0 && <span className="nav-count">{pendingBallots.length}</span>}
            </button>
          ))}
        </nav>
        <div className="nav-label system-label">SISTEM</div>
        <button className="nav-item" onClick={() => setFeedback({ kind: 'success', text: 'Pengaturan jaringan demo: Edge 192.168.1.101 · Cloud 192.168.1.102' })}><Settings2 size={18} strokeWidth={1.9} /><span>Pengaturan</span></button>
        <div className="sidebar-spacer" />
        <div className="edge-card">
          <div className="edge-card-head"><span className={`live-dot ${cloudOnline ? '' : 'dot-offline'}`} />{cloudOnline ? 'Semua sistem normal' : 'Cloud tidak terhubung'}</div>
          <p>{cloudOnline ? 'Edge dan Cloud tersinkron dengan baik.' : `${pendingBallots.length} transaksi menunggu sinkronisasi.`}</p>
          <div className="edge-progress"><span style={{ width: cloudOnline ? '100%' : '42%' }} /></div>
          <small><span>EDGE</span> 192.168.1.101 <span className="edge-cloud-separator">→</span> CLOUD</small>
        </div>
        <button className="profile-button"><span className="avatar">LA</span><span className="profile-copy"><strong>Lyra Attallah</strong><small>Operator sistem</small></span><MoreHorizontal size={18} /></button>
      </aside>

      <section className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu icon-button" aria-label="Buka navigasi" onClick={() => setMobileNavOpen(true)}><Menu size={20} /></button>
            <div className="breadcrumb"><span>Ruang pemilihan</span><span className="crumb-slash">/</span><strong>{navItems.find((item) => item.key === view)?.label}</strong></div>
          </div>
          <div className="topbar-actions">
            <div className="cloud-indicator"><span className={`live-dot ${cloudOnline ? '' : 'dot-offline'}`} /><span>{cloudOnline ? 'Cloud online' : 'Mode offline'}</span></div>
            <button className="icon-button help-button" aria-label="Bantuan" onClick={() => setFeedback({ kind: 'success', text: 'Approval voting: pemilih dapat menyetujui lebih dari satu kandidat.' })}><CircleHelp size={19} /></button>
            <span className="topbar-divider" />
            <span className="top-avatar">LA</span>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">{now ? now.toLocaleUpperCase('id-ID') : 'SISTEM VOTING EDGE–CLOUD'} <span className="eyebrow-dot">·</span> TPS-01</div>
              <h1>{view === 'booth' ? 'Bilik suara' : view === 'activity' ? 'Aktivitas transaksi' : view === 'evidence' ? 'Bukti simulasi laporan' : 'Voting film & musik terbaik'}<span className="heading-period">.</span></h1>
              <p className="page-subtitle">{view === 'booth' ? 'Setujui satu atau beberapa nominasi dalam satu surat suara.' : view === 'activity' ? 'Pantau jejak transaksi dari Edge hingga Cloud.' : view === 'evidence' ? 'Rekonstruksi Gambar 1–7 dan Log 1–2 dengan data hasil pengujian.' : 'Aplikasi Voting Terdistribusi dengan aturan Approval Voting.'}</p>
            </div>
            <div className="heading-actions">
              {!loading && ballots.length === 0 && <button className="button button-outline" onClick={runReportScenario} disabled={runningScenario || !pollOpen || !cloudOnline}><Activity size={15} />{runningScenario ? 'Menjalankan uji…' : 'Jalankan uji laporan (10 pemilih)'}</button>}
              <button className="button button-outline" onClick={resetDemo}><RefreshCw size={15} /> Perbarui data</button>
              <button className={`button ${pollOpen ? 'button-close' : 'button-open'}`} onClick={togglePoll}>{pollOpen ? <><span className="button-state-dot" /> Tutup pemungutan</> : <><Vote size={15} /> Buka pemungutan</>}</button>
            </div>
          </div>

          {view !== 'evidence' && <div className="demo-banner"><span className="demo-icon"><ShieldCheck size={16} /></span><span><strong>Mode simulasi</strong> Transaksi aktual Edge–Cloud; angka benchmark di bawah diambil dari laporan.</span><button onClick={() => setFeedback({ kind: 'success', text: 'Simulasi ini memperagakan validasi approval voting, antrean offline, dan sinkronisasi Edge–Cloud.' })} aria-label="Info tentang simulasi"><CircleHelp size={15} /></button></div>}

          {feedback && <div className={`feedback ${feedback.kind}`} role="status"><span>{feedback.kind === 'success' ? <CheckCircle2 size={17} /> : <X size={17} />}{feedback.text}</span><button onClick={() => setFeedback(null)} aria-label="Tutup pesan"><X size={15} /></button></div>}

          {view !== 'evidence' && <div className="stats-grid">
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-voters"><TicketCheck size={18} /></span><span className="stat-trend"><ArrowUpRight size={14} /> 12,8%</span></div><div className="stat-value">10<span className="stat-unit"> pemilih uji</span></div><div className="stat-label">Roster pengujian laporan</div><div className="stat-foot"><span className="foot-dot green-dot" />{syncedBallots.length + pendingBallots.length} surat suara tercatat</div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-ballots"><Vote size={18} /></span><span className="stat-pill">F-07 · 10 transaksi</span></div><div className="stat-value">{syncedBallots.length + pendingBallots.length}<span className="stat-unit"> suara</span></div><div className="stat-label">Surat suara terkumpul</div><div className="stat-foot"><span className="foot-dot blue-dot" />{pendingBallots.length} menunggu sinkronisasi</div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-approvals"><Check size={18} /></span><span className="stat-pill">Approval</span></div><div className="stat-value">{totalApprovals}<span className="stat-unit"> persetujuan</span></div><div className="stat-label">Total pilihan tercatat</div><div className="stat-foot"><span className="foot-dot purple-dot" />Multi-pilihan per surat suara</div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-icon icon-latency"><Activity size={18} /></span><span className="stat-trend trend-good"><ArrowDownLeft size={14} /> stabil</span></div><div className="stat-value">42<span className="stat-unit"> ms</span></div><div className="stat-label">Rata-rata latency <span className="info-dot">i</span></div><div className="stat-foot"><span className="foot-dot green-dot" />p95 58,40 ms · uji 20 transaksi</div></article>
          </div>}

          {view === 'evidence' ? (
            <ReportEvidence />
          ) : view === 'booth' ? (
            <div className="booth-layout">
              <section className="panel booth-panel">
                <div className="panel-heading"><div><div className="panel-kicker">EDGE NODE <span className="node-status"><span className="live-dot" /> AKTIF</span></div><h2>Surat suara</h2><p className="panel-description">Pilih satu atau lebih kandidat yang Anda setujui.</p></div><div className="booth-number">01</div></div>
                <form onSubmit={submitBallot}>
                  <label className="field-label" htmlFor="voter-id">Nomor pemilih <span className="required">*</span></label>
                  <div className="voter-input-wrap"><TicketCheck size={17} /><input id="voter-id" value={voterId} onChange={(event) => setVoterId(event.target.value)} placeholder="Contoh: VTR-011" autoComplete="off" /><span className="input-hint">Format: VTR-001</span></div>
                  <div className="choices-heading"><span className="field-label">Nominasi <span className="required">*</span></span><span>{selected.length} dipilih</span></div>
                  <div className="candidate-list">
                    {candidates.map((candidate, index) => {
                      const isSelected = selected.includes(candidate.id)
                      return <button type="button" key={candidate.id} className={`candidate-option ${isSelected ? 'candidate-selected' : ''}`} onClick={() => setSelected((current) => isSelected ? current.filter((id) => id !== candidate.id) : [...current, candidate.id])} aria-pressed={isSelected}>
                        <span className={`candidate-number ${isSelected ? 'candidate-number-selected' : ''}`}>{String(index + 1).padStart(2, '0')}</span><span className="candidate-name"><strong>{candidate.title}</strong><small>{candidate.id} · {candidate.subtitle}</small></span><span className={`candidate-checkbox ${isSelected ? 'checkbox-checked' : ''}`}>{isSelected && <Check size={13} />}</span>
                      </button>
                    })}
                  </div>
                  <div className="approval-note"><CheckCircle2 size={16} /><span><strong>Approval voting</strong> — Anda boleh memilih lebih dari satu kandidat.</span></div>
                  <button className="button submit-vote" type="submit" disabled={!pollOpen}><Vote size={16} />{pollOpen ? 'Kirim suara' : 'Pemungutan ditutup'}<span className="submit-arrow">→</span></button>
                </form>
              </section>
              <aside className="booth-aside">
                <section className="panel connection-panel"><div className="panel-topline"><span>KONEKSI EDGE–CLOUD</span><MoreHorizontal size={17} /></div><div className="connection-diagram"><div className="node-card"><span className="node-icon edge-node-icon"><Activity size={17} /></span><strong>Edge TPS-01</strong><small>192.168.1.101:8080</small><span className="node-live"><span className="live-dot" />Aktif</span></div><div className={`connection-line ${cloudOnline ? 'line-online' : 'line-offline'}`}><span>{cloudOnline ? <ArrowUpRight size={15} /> : <WifiOff size={15} />}</span><small>{cloudOnline ? 'HTTP · 42 ms' : 'Terputus'}</small></div><div className={`node-card ${!cloudOnline ? 'node-down' : ''}`}><span className="node-icon cloud-node-icon"><Database size={17} /></span><strong>Cloud pusat</strong><small>192.168.1.102:9090</small><span className={`node-live ${!cloudOnline ? 'node-offline-text' : ''}`}><span className={`live-dot ${cloudOnline ? '' : 'dot-offline'}`} />{cloudOnline ? 'Aktif' : 'Offline'}</span></div></div><button className={`network-toggle ${cloudOnline ? '' : 'network-restored'}`} onClick={() => setNetwork(!cloudOnline)}>{cloudOnline ? <><WifiOff size={15} /> Simulasikan gangguan jaringan</> : <><Wifi size={15} /> Pulihkan koneksi Cloud</>}</button></section>
                <section className="offline-tip"><span className="tip-icon"><RefreshCw size={16} /></span><div><strong>Store-and-forward aktif</strong><p>Saat Cloud terputus, Edge tetap menerima suara dan menyimpannya di antrean lokal.</p></div></section>
              </aside>
            </div>
          ) : (
            <>
              <div className="dashboard-grid">
                <section className="panel results-panel">
                  <div className="panel-heading"><div><div className="panel-kicker">HASIL SEMENTARA</div><h2>Perolehan persetujuan</h2><p className="panel-description">Jumlah suara yang disetujui per kandidat.</p></div><button className="icon-button panel-menu" aria-label="Opsi hasil"><MoreHorizontal size={19} /></button></div>
                  <div className="results-legend"><span><i className="legend-dot legend-blue" />Persetujuan</span><span><i className="legend-dot legend-pale" />Belum memilih</span></div>
                  <div className="results-list">
                    {approvals.map((candidate, index) => {
                      const pct = syncedBallots.length ? Math.round(candidate.count / syncedBallots.length * 100) : 0
                      return <div className="result-row" key={candidate.id}><div className="result-label"><span className={`result-rank ${index === 0 && candidate.count > 0 ? 'rank-first' : ''}`}>{String(index + 1).padStart(2, '0')}</span><span className="result-name"><strong>{candidate.title}</strong><small>{candidate.id}</small></span><span className="result-count">{candidate.count}<small> suara</small></span></div><div className="result-track"><span className={`result-fill ${index === 0 && candidate.count > 0 ? 'fill-first' : ''}`} style={{ width: `${pct}%` }} /></div><div className="result-percent">{pct}% pemilih</div></div>
                    })}
                  </div>
                  <div className="results-footer"><span><span className="live-dot" /> Diperbarui {lastSync.toLowerCase()}</span><span>{syncedBallots.length} surat suara sah</span></div>
                </section>

                <section className="panel system-panel">
                  <div className="panel-heading"><div><div className="panel-kicker">STATUS SISTEM</div><h2>Node aktif</h2></div><button className="icon-button panel-menu" aria-label="Pengaturan node"><MoreHorizontal size={19} /></button></div>
                  <div className="node-list">
                    <div className="system-node"><span className="system-node-icon edge-node-icon"><Activity size={17} /></span><div className="system-node-copy"><strong>Edge TPS-01</strong><small>192.168.1.101:8080</small></div><span className="status-label"><i className="live-dot" />Online</span></div>
                    <div className="node-connector"><span /><small>HTTP REST · 42 ms</small><span /></div>
                    <div className="system-node"><span className="system-node-icon cloud-node-icon"><Database size={17} /></span><div className="system-node-copy"><strong>Cloud pusat</strong><small>192.168.1.102:9090</small></div><span className={`status-label ${cloudOnline ? '' : 'status-offline'}`}><i className={`live-dot ${cloudOnline ? '' : 'dot-offline'}`} />{cloudOnline ? 'Online' : 'Offline'}</span></div>
                  </div>
                  <div className="system-footer"><span><span className={`live-dot ${cloudOnline ? '' : 'dot-offline'}`} />{cloudOnline ? 'Seluruh node beroperasi' : 'Gangguan jaringan disimulasikan'}</span><button onClick={() => setNetwork(!cloudOnline)}>{cloudOnline ? 'Uji offline' : 'Pulihkan'} <ArrowUpRight size={13} /></button></div>
                </section>
              </div>

              <section className="panel benchmark-panel">
                <div className="panel-heading"><div><div className="panel-kicker">PENGUJIAN KINERJA</div><h2>Benchmark Edge–Cloud</h2><p className="panel-description">Angka hasil uji yang dicatat pada laporan (bukan pengukuran sesi ini).</p></div><span className="stat-pill">Wi-Fi 5 GHz</span></div>
                <div className="table-wrap"><table><thead><tr><th>UJI</th><th>TRANSAKSI</th><th>WAKTU TOTAL</th><th>LATENCY RATA-RATA</th><th>P95</th><th>THROUGHPUT</th></tr></thead><tbody>
                  <tr><td>01</td><td>20</td><td>0,84 dtk</td><td>42,00 ms</td><td>58,40 ms</td><td>23,81 trx/dtk</td></tr>
                  <tr><td>02</td><td>50</td><td>2,35 dtk</td><td>47,00 ms</td><td>69,20 ms</td><td>21,28 trx/dtk</td></tr>
                  <tr><td>03</td><td>100</td><td>5,60 dtk</td><td>56,00 ms</td><td>88,50 ms</td><td>17,86 trx/dtk</td></tr>
                </tbody></table></div>
              </section>

              <section className="panel activity-panel">
                <div className="activity-heading"><div><div className="panel-kicker">JEJAK TRANSAKSI</div><h2>Aktivitas terbaru</h2><p className="panel-description">Transaksi Edge dan status penyetoran ke Cloud.</p></div><div className="activity-actions"><label className="search-box"><Search size={15} /><input aria-label="Cari transaksi" placeholder="Cari pemilih..." value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} /></label><button className="button button-outline view-all" onClick={() => setView('activity')}>Lihat semua <ArrowUpRight size={14} /></button></div></div>
                <div className="table-wrap"><table><thead><tr><th>PEMILIH</th><th>ID TRANSAKSI</th><th>PILIHAN</th><th>WAKTU</th><th>STATUS</th><th aria-label="Detail" /></tr></thead><tbody>
                  {activityRows.slice(0, 5).map((ballot) => <tr key={ballot.id}><td><span className="table-voter"><span className="voter-avatar">{ballot.voterId.slice(-2)}</span><strong>{ballot.voterId}</strong></span></td><td><code>{ballot.id.slice(0, 8)}...{ballot.id.slice(-4)}</code></td><td><span className="choice-chips">{ballot.choices.map((choice) => <i key={choice}>{choice.slice(-2)}</i>)}</span></td><td><span className="table-time"><Clock3 size={13} />{ballot.time}</span></td><td><span className={`table-status ${ballot.status === 'SYNCED' ? 'status-synced' : 'status-pending'}`}><i />{ballot.status === 'SYNCED' ? 'Tersinkron' : 'Menunggu'}</span></td><td><button className="row-more" aria-label={`Detail ${ballot.voterId}`} onClick={() => setFeedback({ kind: 'success', text: `Transaksi ${ballot.id} berisi ${ballot.choices.length} persetujuan.` })}><MoreHorizontal size={17} /></button></td></tr>)}
                  {activityRows.length === 0 && <tr><td className="empty-row" colSpan={6}>Tidak ada transaksi yang cocok dengan pencarian.</td></tr>}
                </tbody></table></div>
                <div className="table-footer"><span>Menampilkan <strong>{Math.min(5, activityRows.length)}</strong> dari <strong>{activityRows.length}</strong> transaksi</span><button onClick={() => setView('activity')}>Lihat semua transaksi <ArrowUpRight size={13} /></button></div>
              </section>
              <div className="dashboard-bottom"><div><span className="bottom-icon"><SlidersHorizontal size={15} /></span><span><strong>Approval voting</strong> Pemilih dapat menyetujui beberapa kandidat dalam satu surat suara.</span></div><button onClick={resetDemo}>Kembalikan data awal <RefreshCw size={13} /></button></div>
            </>
          )}

          {view === 'activity' && <section className="panel full-activity"><div className="panel-heading"><div><div className="panel-kicker">AUDIT LOG</div><h2>Semua transaksi</h2><p className="panel-description">{ballots.length} catatan transaksi tercatat di node Edge.</p></div><button className="button button-outline" onClick={() => setNetwork(true)}><RefreshCw size={14} /> Sinkronkan antrean</button></div><div className="table-wrap"><table><thead><tr><th>PEMILIH</th><th>ID TRANSAKSI</th><th>PILIHAN</th><th>WAKTU</th><th>STATUS</th></tr></thead><tbody>{activityRows.map((ballot) => <tr key={ballot.id}><td><span className="table-voter"><span className="voter-avatar">{ballot.voterId.slice(-2)}</span><strong>{ballot.voterId}</strong></span></td><td><code>{ballot.id}</code></td><td><span className="choice-chips">{ballot.choices.map((choice) => <i key={choice}>{choice.slice(-2)}</i>)}</span></td><td><span className="table-time"><Clock3 size={13} />{ballot.time}</span></td><td><span className={`table-status ${ballot.status === 'SYNCED' ? 'status-synced' : 'status-pending'}`}><i />{ballot.status === 'SYNCED' ? 'Tersinkron' : 'Menunggu'}</span></td></tr>)}</tbody></table></div></section>}
          <footer className="page-footer"><span>© 2026 PilihKarya <i /> Purwarupa Sistem Komputasi Terdistribusi</span><span><span className="footer-lock"><ShieldCheck size={13} /></span> Sistem voting Edge–Cloud</span></footer>
        </div>
      </section>
    </main>
  )
}
