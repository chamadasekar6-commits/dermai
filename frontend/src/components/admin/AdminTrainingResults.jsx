import { useState, useEffect } from 'react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, RadarChart, Radar, PolarGrid, PolarAngleAxis,
  PolarRadiusAxis, BarChart, Bar, Cell,
} from 'recharts'
import toast from 'react-hot-toast'
import { trainingAPI } from '../../services/api'

const CLASS_LABELS = {
  berjerawat: 'Berjerawat',
  berminyak:  'Berminyak',
  kering:     'Kering',
  normal:     'Normal',
}

// Alphabetical order — must match ImageFolder and confusion matrix row/col order
const SKIN_CLASSES = ['berjerawat', 'berminyak', 'kering', 'normal']

const F1_COLORS = ['#f87171', '#818cf8', '#2dd4bf', '#22c55e']

const TOOLTIP_STYLE = {
  contentStyle: { background: '#0f1117', border: '1px solid #1e2035', borderRadius: 8 },
  labelStyle: { color: '#e2e8f0' },
  itemStyle: { color: '#e2e8f0' },
}

function MetricCard({ label, value, color, sub }) {
  return (
    <div style={{
      background: '#0f1117', borderRadius: 12, padding: '18px 20px',
      border: '1px solid #1e2035', textAlign: 'center',
    }}>
      <div style={{ fontSize: 26, fontWeight: 800, color, marginBottom: 4 }}>{value}</div>
      <div style={{ fontSize: 13, fontWeight: 600, color: '#e2e8f0' }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{sub}</div>}
    </div>
  )
}

function F1Badge({ score }) {
  const color = score >= 0.8 ? '#22c55e' : score >= 0.6 ? '#f59e0b' : '#f87171'
  return (
    <span style={{
      display: 'inline-block', padding: '2px 10px', borderRadius: 20,
      fontSize: 13, fontWeight: 700, color,
      background: `${color}18`,
    }}>
      {(score * 100).toFixed(1)}%
    </span>
  )
}

export default function AdminTrainingResults() {
  const [history, setHistory] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [results, setResults] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    trainingAPI.history()
      .then(data => {
        const sessions = Array.isArray(data) ? data : (data.sessions || [])
        setHistory(sessions)
        // Auto-select latest completed session
        const latest = sessions.find(s => s.status === 'done')
        if (latest) setSelectedId(latest.id)
      })
      .catch(() => toast.error('Gagal memuat riwayat training'))
  }, [])

  useEffect(() => {
    if (!selectedId) return
    setLoading(true)
    setResults(null)
    trainingAPI.results(selectedId)
      .then(setResults)
      .catch(() => toast.error('Gagal memuat hasil training'))
      .finally(() => setLoading(false))
  }, [selectedId])

  // Prepare chart data
  const epochData = results?.epoch_logs?.map(e => ({
    epoch: `E${e.epoch}`,
    'Train Acc': +(e.accuracy * 100).toFixed(2),
    'Val Acc': +(e.val_accuracy * 100).toFixed(2),
    'Train Loss': +e.loss.toFixed(4),
    'Val Loss': +e.val_loss.toFixed(4),
  })) || []

  const f1Data = results?.f1_scores
    ? Object.entries(results.f1_scores)
        .filter(([k]) => !['macro_avg', 'weighted_avg'].includes(k))
        .map(([cls, score], i) => ({
          class: CLASS_LABELS[cls] || cls,
          f1: +(score * 100).toFixed(2),
          fill: F1_COLORS[i % F1_COLORS.length],
        }))
    : []

  const radarData = f1Data.map(d => ({ subject: d.class, F1: d.f1, fullMark: 100 }))

  const hasEpochData = epochData.length > 0
  const hasF1Data = f1Data.length > 0

  return (
    <div>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Hasil Training Model</h2>
          <p className="panel-sub">Confusion matrix, classification report, F1 score per kelas, dan grafik akurasi/loss</p>
        </div>
      </div>

      {/* Session selector */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 className="card-title">Pilih Sesi Training</h3>
        {history.filter(s => s.status === 'done').length === 0 ? (
          <p style={{ color: '#64748b', fontSize: 14 }}>Belum ada sesi training yang berhasil.</p>
        ) : (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {history.filter(s => s.status === 'done').map(s => (
              <button
                key={s.id}
                onClick={() => setSelectedId(s.id)}
                style={{
                  padding: '8px 16px', borderRadius: 8, border: '1px solid',
                  cursor: 'pointer', fontSize: 13, fontWeight: 600,
                  borderColor: selectedId === s.id ? '#818cf8' : '#1e2035',
                  background: selectedId === s.id ? 'rgba(129,140,248,0.12)' : '#0f1117',
                  color: selectedId === s.id ? '#818cf8' : '#94a3b8',
                  transition: 'all 0.2s',
                }}
              >
                #{s.id} — {s.status === 'done' ? '✅' : s.status === 'failed' ? '❌' : '⏳'}{' '}
                {s.val_accuracy ? `${(s.val_accuracy * 100).toFixed(1)}% acc` : s.status}
                <span style={{ fontSize: 11, color: '#475569', marginLeft: 8 }}>
                  {s.started_at ? new Date(s.started_at).toLocaleDateString('id-ID') : ''}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {loading && (
        <div style={{ textAlign: 'center', padding: 60, color: '#64748b' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>⟳</div>
          Memuat hasil training...
        </div>
      )}

      {results && !loading && (
        <>
          {/* Summary cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 24 }}>
            <MetricCard
              label="Val Accuracy"
              value={results.val_accuracy ? `${(results.val_accuracy * 100).toFixed(2)}%` : '-'}
              color="#22c55e"
              sub="Akurasi validasi akhir"
            />
            <MetricCard
              label="Val Loss"
              value={results.val_loss?.toFixed(4) ?? '-'}
              color="#f87171"
              sub="Loss validasi akhir"
            />
            <MetricCard
              label="F1 Macro Avg"
              value={results.f1_scores?.macro_avg ? `${(results.f1_scores.macro_avg * 100).toFixed(2)}%` : '-'}
              color="#818cf8"
              sub="Rata-rata F1 semua kelas"
            />
            <MetricCard
              label="F1 Weighted Avg"
              value={results.f1_scores?.weighted_avg ? `${(results.f1_scores.weighted_avg * 100).toFixed(2)}%` : '-'}
              color="#2dd4bf"
              sub="F1 berbobot jumlah sampel"
            />
          </div>

          {/* Confusion Matrix */}
          {results.confusion_matrix && (
            <div className="card" style={{ marginBottom: 24 }}>
              <h3 className="card-title">Confusion Matrix</h3>
              <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
                Baris = kelas aktual, Kolom = kelas prediksi. Diagonal hijau = prediksi benar.
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ borderCollapse: 'collapse', margin: '0 auto' }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '8px 12px', color: '#64748b', fontSize: 12 }}>Aktual ↓ / Prediksi →</th>
                      {SKIN_CLASSES.map(cls => (
                        <th key={cls} style={{ padding: '8px 16px', color: '#94a3b8', fontSize: 12, textAlign: 'center' }}>
                          {CLASS_LABELS[cls]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {results.confusion_matrix.map((row, i) => {
                      const rowTotal = row.reduce((a, b) => a + b, 0)
                      return (
                        <tr key={i}>
                          <td style={{ padding: '8px 12px', color: '#94a3b8', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
                            {CLASS_LABELS[SKIN_CLASSES[i]]}
                          </td>
                          {row.map((val, j) => {
                            const intensity = rowTotal > 0 ? val / rowTotal : 0
                            const isCorrect = i === j
                            const bg = isCorrect
                              ? `rgba(34,197,94,${0.15 + intensity * 0.7})`
                              : intensity > 0 ? `rgba(248,113,113,${intensity * 0.6})` : '#0f1117'
                            return (
                              <td key={j} style={{
                                padding: '14px 24px', textAlign: 'center',
                                background: bg, border: '1px solid #1e2035',
                                fontSize: 18, fontWeight: val > 0 ? 700 : 400,
                                color: isCorrect ? '#22c55e' : val > 0 ? '#f87171' : '#374151',
                                minWidth: 70,
                              }}>
                                {val}
                                {rowTotal > 0 && (
                                  <div style={{ fontSize: 10, color: isCorrect ? '#22c55e99' : '#f8717199', fontWeight: 400, marginTop: 2 }}>
                                    {(val / rowTotal * 100).toFixed(0)}%
                                  </div>
                                )}
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', gap: 20, justifyContent: 'center', marginTop: 12, fontSize: 12, color: '#64748b' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 12, height: 12, background: 'rgba(34,197,94,0.6)', borderRadius: 2, display: 'inline-block' }} />
                  Prediksi Benar
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ width: 12, height: 12, background: 'rgba(248,113,113,0.6)', borderRadius: 2, display: 'inline-block' }} />
                  Prediksi Salah
                </span>
              </div>
            </div>
          )}

          {/* Classification Report — seperti output sklearn di Colab */}
          {results.classification_report && Object.keys(results.classification_report).length > 0 && (
            <div className="card" style={{ marginBottom: 24 }}>
              <h3 className="card-title">Classification Report</h3>
              <p style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
                Precision, Recall, F1-Score, dan Support per kelas — sesuai output sklearn di Colab.
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'monospace' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #1e2035' }}>
                      {['Kelas', 'Precision', 'Recall', 'F1-Score', 'Support'].map(h => (
                        <th key={h} style={{
                          padding: '10px 16px', textAlign: h === 'Kelas' ? 'left' : 'center',
                          color: '#64748b', fontSize: 12, letterSpacing: 0.5,
                        }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {SKIN_CLASSES.map((cls, i) => {
                      const r = results.classification_report[cls]
                      if (!r) return null
                      const color = F1_COLORS[i % F1_COLORS.length]
                      return (
                        <tr key={cls} style={{ borderBottom: '1px solid #1e2035' }}>
                          <td style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 10, height: 10, borderRadius: '50%', background: color, flexShrink: 0, display: 'inline-block' }} />
                            <span style={{ fontWeight: 600, fontSize: 14 }}>{CLASS_LABELS[cls]}</span>
                          </td>
                          {[
                            { val: r.precision, key: 'precision' },
                            { val: r.recall,    key: 'recall' },
                            { val: r.f1_score,  key: 'f1_score' },
                          ].map(({ val, key }) => {
                            const pct = val * 100
                            const c = pct >= 80 ? '#22c55e' : pct >= 65 ? '#f59e0b' : '#f87171'
                            return (
                              <td key={key} style={{ padding: '12px 16px', textAlign: 'center' }}>
                                <span style={{ fontWeight: 700, fontSize: 15, color: c }}>
                                  {pct.toFixed(2)}%
                                </span>
                                <div style={{ height: 3, background: '#1e2035', borderRadius: 2, marginTop: 4, width: 60, margin: '4px auto 0' }}>
                                  <div style={{ height: '100%', width: `${pct}%`, background: c, borderRadius: 2 }} />
                                </div>
                              </td>
                            )
                          })}
                          <td style={{ padding: '12px 16px', textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
                            {r.support}
                          </td>
                        </tr>
                      )
                    })}

                    {/* Separator */}
                    <tr><td colSpan={5} style={{ height: 8, background: 'transparent' }} /></tr>

                    {/* Accuracy row */}
                    {results.classification_report.accuracy != null && (
                      <tr style={{ borderTop: '1px solid #1e2035', background: 'rgba(34,197,94,0.04)' }}>
                        <td style={{ padding: '10px 16px', fontWeight: 700, fontSize: 14, color: '#22c55e' }}>
                          Accuracy
                        </td>
                        <td colSpan={2} />
                        <td style={{ padding: '10px 16px', textAlign: 'center', fontWeight: 800, fontSize: 16, color: '#22c55e' }}>
                          {(results.classification_report.accuracy * 100).toFixed(2)}%
                        </td>
                        <td style={{ padding: '10px 16px', textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
                          {results.classification_report.macro_avg?.support ?? '-'}
                        </td>
                      </tr>
                    )}

                    {/* Macro avg row */}
                    {results.classification_report.macro_avg && (
                      <tr style={{ borderTop: '1px solid #1e2035', background: 'rgba(129,140,248,0.05)' }}>
                        <td style={{ padding: '10px 16px', fontWeight: 600, fontSize: 13, color: '#818cf8' }}>
                          Macro Avg
                        </td>
                        {['precision', 'recall', 'f1_score'].map(k => (
                          <td key={k} style={{ padding: '10px 16px', textAlign: 'center', color: '#818cf8', fontWeight: 600, fontSize: 14 }}>
                            {(results.classification_report.macro_avg[k] * 100).toFixed(2)}%
                          </td>
                        ))}
                        <td style={{ padding: '10px 16px', textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
                          {results.classification_report.macro_avg.support ?? '-'}
                        </td>
                      </tr>
                    )}

                    {/* Weighted avg row */}
                    {results.classification_report.weighted_avg && (
                      <tr style={{ background: 'rgba(45,212,191,0.04)' }}>
                        <td style={{ padding: '10px 16px', fontWeight: 600, fontSize: 13, color: '#2dd4bf' }}>
                          Weighted Avg
                        </td>
                        {['precision', 'recall', 'f1_score'].map(k => (
                          <td key={k} style={{ padding: '10px 16px', textAlign: 'center', color: '#2dd4bf', fontWeight: 600, fontSize: 14 }}>
                            {(results.classification_report.weighted_avg[k] * 100).toFixed(2)}%
                          </td>
                        ))}
                        <td style={{ padding: '10px 16px', textAlign: 'center', color: '#94a3b8', fontSize: 14 }}>
                          {results.classification_report.weighted_avg.support ?? '-'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* F1 Score per class */}
          {hasF1Data && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 24 }}>
              {/* Bar chart F1 */}
              <div className="card">
                <h3 className="card-title">F1 Score per Kelas</h3>
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={f1Data} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e2035" />
                    <XAxis dataKey="class" stroke="#64748b" tick={{ fontSize: 12 }} />
                    <YAxis stroke="#64748b" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                    <Tooltip
                      {...TOOLTIP_STYLE}
                      formatter={v => [`${v}%`, 'F1 Score']}
                    />
                    <Bar dataKey="f1" radius={[8, 8, 0, 0]}>
                      {f1Data.map((entry, i) => (
                        <Cell key={i} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>

                {/* F1 table */}
                <div style={{ marginTop: 16 }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid #1e2035' }}>
                        <th style={{ padding: '8px 12px', textAlign: 'left', color: '#64748b', fontSize: 12 }}>Kelas</th>
                        <th style={{ padding: '8px 12px', textAlign: 'right', color: '#64748b', fontSize: 12 }}>F1 Score</th>
                        <th style={{ padding: '8px 12px', textAlign: 'right', color: '#64748b', fontSize: 12 }}>Kualitas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {f1Data.map((d, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #1e2035' }}>
                          <td style={{ padding: '10px 12px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ width: 10, height: 10, borderRadius: '50%', background: d.fill, display: 'inline-block' }} />
                            {d.class}
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                            <F1Badge score={d.f1 / 100} />
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12, color: '#64748b' }}>
                            {d.f1 >= 80 ? 'Baik' : d.f1 >= 60 ? 'Cukup' : 'Perlu Perbaikan'}
                          </td>
                        </tr>
                      ))}
                      {results.f1_scores?.macro_avg && (
                        <tr style={{ borderTop: '2px solid #1e2035', background: 'rgba(129,140,248,0.05)' }}>
                          <td style={{ padding: '10px 12px', fontSize: 13, fontWeight: 600, color: '#818cf8' }}>Macro Avg</td>
                          <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                            <F1Badge score={results.f1_scores.macro_avg} />
                          </td>
                          <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 12, color: '#64748b' }}>—</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Radar chart */}
              <div className="card">
                <h3 className="card-title">Radar F1 Score</h3>
                <ResponsiveContainer width="100%" height={280}>
                  <RadarChart data={radarData}>
                    <PolarGrid stroke="#1e2035" />
                    <PolarAngleAxis dataKey="subject" tick={{ fill: '#94a3b8', fontSize: 12 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fill: '#64748b', fontSize: 10 }} />
                    <Radar
                      name="F1 Score"
                      dataKey="F1"
                      stroke="#818cf8"
                      fill="#818cf8"
                      fillOpacity={0.25}
                      strokeWidth={2}
                    />
                    <Tooltip
                      {...TOOLTIP_STYLE}
                      formatter={v => [`${v}%`, 'F1 Score']}
                    />
                  </RadarChart>
                </ResponsiveContainer>
                <div style={{ textAlign: 'center', fontSize: 12, color: '#64748b', marginTop: 8 }}>
                  Semakin luas area, semakin seimbang performa antar kelas
                </div>
              </div>
            </div>
          )}

          {/* Epoch charts */}
          {hasEpochData && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 24 }}>
              {/* Accuracy chart */}
              <div className="card">
                <h3 className="card-title">Akurasi per Epoch</h3>
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={epochData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e2035" />
                    <XAxis dataKey="epoch" stroke="#64748b" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                    <YAxis stroke="#64748b" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                    <Tooltip {...TOOLTIP_STYLE} formatter={v => [`${v}%`]} />
                    <Legend wrapperStyle={{ fontSize: 12, color: '#94a3b8' }} />
                    <Line type="monotone" dataKey="Train Acc" stroke="#818cf8" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                    <Line type="monotone" dataKey="Val Acc" stroke="#22c55e" strokeWidth={2} dot={false} activeDot={{ r: 4 }} strokeDasharray="5 3" />
                  </LineChart>
                </ResponsiveContainer>
              </div>

              {/* Loss chart */}
              <div className="card">
                <h3 className="card-title">Loss per Epoch</h3>
                <ResponsiveContainer width="100%" height={260}>
                  <LineChart data={epochData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e2035" />
                    <XAxis dataKey="epoch" stroke="#64748b" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                    <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                    <Tooltip {...TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: 12, color: '#94a3b8' }} />
                    <Line type="monotone" dataKey="Train Loss" stroke="#f87171" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
                    <Line type="monotone" dataKey="Val Loss" stroke="#f59e0b" strokeWidth={2} dot={false} activeDot={{ r: 4 }} strokeDasharray="5 3" />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {!hasEpochData && !hasF1Data && (
            <div className="card" style={{ textAlign: 'center', padding: 48, color: '#64748b' }}>
              <div style={{ fontSize: 40, marginBottom: 12 }}>📊</div>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Data grafik tidak tersedia</div>
              <div style={{ fontSize: 13 }}>
                Sesi training ini tidak menyimpan data epoch atau F1 score.<br />
                Jalankan training baru untuk melihat grafik lengkap.
              </div>
            </div>
          )}

          {/* Session info */}
          <div className="card">
            <h3 className="card-title">Info Sesi Training #{results.id}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
              {[
                { label: 'Status', value: results.status === 'done' ? '✅ Selesai' : results.status === 'failed' ? '❌ Gagal' : results.status },
                { label: 'Total Epochs', value: results.epochs ?? '-' },
                { label: 'Mulai', value: results.started_at ? new Date(results.started_at).toLocaleString('id-ID') : '-' },
                { label: 'Selesai', value: results.finished_at ? new Date(results.finished_at).toLocaleString('id-ID') : '-' },
                { label: 'Durasi', value: results.started_at && results.finished_at
                  ? (() => {
                      const diff = (new Date(results.finished_at) - new Date(results.started_at)) / 1000
                      const m = Math.floor(diff / 60), s = Math.floor(diff % 60)
                      return `${m}m ${s}s`
                    })()
                  : '-'
                },
                { label: 'Epoch Tersimpan', value: results.epoch_logs?.length ?? 0 },
              ].map(item => (
                <div key={item.label} style={{ background: '#0f1117', borderRadius: 10, padding: '14px 16px', border: '1px solid #1e2035' }}>
                  <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>{item.label}</div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{item.value}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {!loading && !results && selectedId && (
        <div className="card" style={{ textAlign: 'center', padding: 48, color: '#64748b' }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>🔍</div>
          <div>Pilih sesi training untuk melihat hasilnya.</div>
        </div>
      )}

      {!loading && history.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: 60, color: '#64748b' }}>
          <div style={{ fontSize: 40, marginBottom: 12 }}>🧠</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 8 }}>Belum ada training</div>
          <div style={{ fontSize: 13 }}>Upload dataset dan jalankan training model terlebih dahulu.</div>
        </div>
      )}
    </div>
  )
}
