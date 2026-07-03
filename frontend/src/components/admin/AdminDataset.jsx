import { useState, useEffect, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import toast from 'react-hot-toast'
import { datasetAPI } from '../../services/api'

const SKIN_CLASSES = [
  { key: 'normal',     label: 'Normal',     emoji: '✨', color: '#22c55e' },
  { key: 'kering',     label: 'Kering',     emoji: '🌵', color: '#2dd4bf' },
  { key: 'berminyak',  label: 'Berminyak',  emoji: '💧', color: '#818cf8' },
  { key: 'berjerawat', label: 'Berjerawat', emoji: '🔵', color: '#f87171' },
]

// ── Confirm Dialog ────────────────────────────────────────
function ConfirmDialog({ open, title, message, confirmLabel = 'Hapus', danger = true, onConfirm, onCancel }) {
  if (!open) return null
  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 1000,
      background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
    }}>
      <div style={{
        background: '#1e2433', border: '1px solid #2d3748', borderRadius: 12,
        padding: 28, maxWidth: 400, width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
      }}>
        <div style={{ fontSize: 32, marginBottom: 12, textAlign: 'center' }}>🗑️</div>
        <h3 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 700, textAlign: 'center' }}>{title}</h3>
        <p style={{ margin: '0 0 24px', fontSize: 13, color: '#94a3b8', textAlign: 'center', lineHeight: 1.6 }}>{message}</p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className="btn-secondary"
            style={{ flex: 1 }}
            onClick={onCancel}
          >
            Batal
          </button>
          <button
            style={{
              flex: 1, padding: '10px 16px', borderRadius: 8, border: 'none',
              background: danger ? '#ef4444' : '#6366f1', color: '#fff',
              fontWeight: 600, fontSize: 13, cursor: 'pointer',
              transition: 'opacity 0.2s',
            }}
            onMouseEnter={e => e.target.style.opacity = 0.85}
            onMouseLeave={e => e.target.style.opacity = 1}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function AdminDataset() {
  const [data, setData] = useState({ stats: {}, total: 0, images: [] })
  const [selectedClass, setSelectedClass] = useState('normal')
  const [uploading, setUploading] = useState(false)
  const [pendingFiles, setPendingFiles] = useState([])

  // Confirm dialog state
  const [confirm, setConfirm] = useState({ open: false, type: null, target: null })

  const load = async () => {
    try {
      const d = await datasetAPI.list()
      setData(d)
    } catch {
      toast.error('Gagal memuat dataset')
    }
  }

  useEffect(() => { load() }, [])

  const onDrop = useCallback((accepted) => {
    const previews = accepted.map(f => ({ file: f, preview: URL.createObjectURL(f) }))
    setPendingFiles(prev => [...prev, ...previews])
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': ['.jpg', '.jpeg', '.png', '.webp'] },
    maxSize: 10 * 1024 * 1024,
  })

  const handleUpload = async () => {
    if (!pendingFiles.length) { toast.error('Pilih gambar terlebih dahulu'); return }
    setUploading(true)
    try {
      const res = await datasetAPI.upload(selectedClass, pendingFiles.map(p => p.file))
      toast.success(`${res.uploaded} gambar berhasil diupload ke kelas ${selectedClass}`)
      if (res.errors.length) toast.error(`${res.errors.length} file gagal: ${res.errors[0]}`)
      setPendingFiles([])
      load()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Upload gagal')
    } finally {
      setUploading(false)
    }
  }

  // ── Delete handlers ──────────────────────────────────────
  const handleDeleteClass = (skinClass) => {
    setConfirm({ open: true, type: 'class', target: skinClass })
  }

  const handleDeleteAll = () => {
    setConfirm({ open: true, type: 'all', target: null })
  }

  const handleConfirm = async () => {
    const { type, target } = confirm
    setConfirm({ open: false, type: null, target: null })

    try {
      if (type === 'class') {
        const sc = SKIN_CLASSES.find(s => s.key === target)
        await datasetAPI.deleteClass(target)
        toast.success(`Dataset kelas ${sc?.label || target} dihapus`)
      } else if (type === 'all') {
        await datasetAPI.deleteAll()
        toast.success('Seluruh dataset berhasil dihapus')
      }
      load()
    } catch {
      toast.error('Gagal menghapus')
    } finally {
      setDeleting(null)
    }
  }

  const removePending = (idx) => setPendingFiles(p => p.filter((_, i) => i !== idx))

  const total = data.total || 0

  // Confirm dialog content
  const confirmContent = {
    class: {
      title: `Hapus Semua Kelas ${SKIN_CLASSES.find(s => s.key === confirm.target)?.label || ''}?`,
      message: `Semua ${data.stats?.[confirm.target] || 0} gambar pada kelas ini akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.`,
      confirmLabel: 'Ya, Hapus Semua',
    },
    all: {
      title: 'Hapus Seluruh Dataset?',
      message: `Semua ${total} gambar dari 4 kelas akan dihapus permanen. Kamu perlu upload ulang dataset sebelum bisa training lagi.`,
      confirmLabel: 'Ya, Hapus Semua',
    },
  }

  const cc = confirmContent[confirm.type] || {}

  return (
    <div>
      {/* Confirm Dialog */}
      <ConfirmDialog
        open={confirm.open}
        title={cc.title}
        message={cc.message}
        confirmLabel={cc.confirmLabel}
        onConfirm={handleConfirm}
        onCancel={() => setConfirm({ open: false, type: null, target: null })}
      />

      {/* Header */}
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Manajemen Dataset</h2>
          <p className="panel-sub">Upload dan kelola gambar training untuk setiap kelas kulit</p>
        </div>
        {total > 0 && (
          <button
            onClick={handleDeleteAll}
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '8px 16px', borderRadius: 8, border: '1px solid #ef4444',
              background: 'transparent', color: '#ef4444',
              fontWeight: 600, fontSize: 13, cursor: 'pointer',
              transition: 'all 0.2s', whiteSpace: 'nowrap',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = '#ef4444'; e.currentTarget.style.color = '#fff' }}
            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = '#ef4444' }}
          >
            🗑️ Hapus Semua Dataset
          </button>
        )}
      </div>

      {/* Stats */}
      <div className="stat-row">
        <div className="stat-box">
          <div className="stat-val accent">{total}</div>
          <div className="stat-lbl">Total Gambar</div>
        </div>
        <div className="stat-box">
          <div className="stat-val teal">4</div>
          <div className="stat-lbl">Kelas Kulit</div>
        </div>
        <div className="stat-box">
          <div className="stat-val green">224×224</div>
          <div className="stat-lbl">Resize Target</div>
        </div>
        <div className="stat-box">
          <div className="stat-val amber">80/20</div>
          <div className="stat-lbl">Train/Val Split</div>
        </div>
      </div>

      {/* Distribution */}
      <div className="card" style={{ marginBottom: 24 }}>
        <h3 className="card-title">Distribusi Dataset</h3>
        {SKIN_CLASSES.map(sc => {
          const count = data.stats?.[sc.key] || 0
          const pct = total > 0 ? (count / total * 100) : 0
          return (
            <div key={sc.key} style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, marginBottom: 4 }}>
                <span>{sc.emoji} {sc.label}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ color: '#64748b' }}>{count} gambar ({pct.toFixed(0)}%)</span>
                  {count > 0 && (
                    <button
                      onClick={() => handleDeleteClass(sc.key)}
                      title={`Hapus semua gambar kelas ${sc.label}`}
                      style={{
                        padding: '2px 8px', borderRadius: 6, border: '1px solid #374151',
                        background: 'transparent', color: '#94a3b8',
                        fontSize: 11, cursor: 'pointer', transition: 'all 0.2s',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = '#ef4444'; e.currentTarget.style.color = '#ef4444' }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = '#374151'; e.currentTarget.style.color = '#94a3b8' }}
                    >
                      🗑️ Hapus Kelas
                    </button>
                  )}
                </div>
              </div>
              <div style={{ height: 6, background: '#0f1117', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: sc.color, borderRadius: 3, transition: 'width 0.6s' }} />
              </div>
            </div>
          )
        })}
      </div>

      {/* Upload Zone */}
      <div className="card" style={{ marginBottom: 24 }}>
        <h3 className="card-title">Upload Gambar Dataset</h3>
        <div style={{ marginBottom: 12 }}>
          <label className="form-label">Pilih Kelas Kulit</label>
          <select className="form-input form-select" value={selectedClass} onChange={e => setSelectedClass(e.target.value)} style={{ maxWidth: 280 }}>
            {SKIN_CLASSES.map(sc => <option key={sc.key} value={sc.key}>{sc.emoji} {sc.label}</option>)}
          </select>
        </div>

        <div {...getRootProps()} className={`drop-admin ${isDragActive ? 'active' : ''}`}>
          <input {...getInputProps()} />
          <span style={{ fontSize: 32 }}>📁</span>
          <p style={{ fontWeight: 600, margin: '8px 0 4px' }}>Drag & drop gambar di sini</p>
          <p style={{ fontSize: 13, color: '#64748b' }}>atau klik untuk memilih • JPG, PNG, WEBP • Multiple files</p>
        </div>

        {pendingFiles.length > 0 && (
          <div>
            <p style={{ fontSize: 13, color: '#94a3b8', margin: '16px 0 10px' }}>
              {pendingFiles.length} file siap diupload ke kelas <strong>{selectedClass}</strong>:
            </p>
            <div className="thumb-grid">
              {pendingFiles.map((p, i) => (
                <div key={i} className="thumb-card">
                  <img src={p.preview} alt="" className="thumb-img" />
                  <button className="thumb-del" onClick={() => removePending(i)}>✕</button>
                  <div className="thumb-name">{p.file.name.slice(0, 18)}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button className="btn-primary" onClick={handleUpload} disabled={uploading}>
                {uploading ? '⟳ Mengupload...' : `⬆ Upload ${pendingFiles.length} Gambar`}
              </button>
              <button className="btn-secondary" onClick={() => setPendingFiles([])}>Batal</button>
            </div>
          </div>
        )}
      </div>

    </div>
  )
}
