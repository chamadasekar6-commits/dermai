import { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import api from '../services/api'

const SKIN_META = {
  normal:     { label: 'Normal',     emoji: '✨', color: '#22c55e' },
  kering:     { label: 'Kering',     emoji: '🌵', color: '#2dd4bf' },
  berminyak:  { label: 'Berminyak',  emoji: '💧', color: '#818cf8' },
  berjerawat: { label: 'Berjerawat', emoji: '🔵', color: '#f87171' },
}

const BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000/api').replace('/api', '')

// Smart image component — shows actual photo, falls back to emoji on error
function ImageWithFallback({ src, alt, fallback }) {
  const [failed, setFailed] = useState(false)

  if (failed) {
    return <span style={{ fontSize: 28 }}>{fallback}</span>
  }

  return (
    <img
      src={src}
      alt={alt}
      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      onError={() => setFailed(true)}
    />
  )
}

// Confidence badge color based on value
function confidenceColor(conf) {
  if (conf >= 0.7) return '#22c55e'   // green — high confidence
  if (conf >= 0.5) return '#f59e0b'   // amber — medium
  return '#f87171'                     // red — low
}

function DetailModal({ item, onClose }) {
  if (!item) return null
  const meta = SKIN_META[item.class] || { label: item.class, emoji: '🔬', color: '#818cf8' }
  const date = new Date(item.date).toLocaleString('id-ID', {
    weekday: 'long', day: '2-digit', month: 'long',
    year: 'numeric', hour: '2-digit', minute: '2-digit'
  })

  const allScores = item.all_scores
    ? (typeof item.all_scores === 'string' ? JSON.parse(item.all_scores) : item.all_scores)
    : null

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#13151f', border: '1px solid #1e2035', borderRadius: 16,
          padding: 28, maxWidth: 480, width: '100%',
          boxShadow: '0 24px 80px rgba(0,0,0,0.6)', maxHeight: '90vh', overflowY: 'auto',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
          <div>
            <p style={{ fontSize: 11, color: '#64748b', marginBottom: 6, letterSpacing: 1 }}>DETAIL ANALISIS</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{
                padding: '4px 12px', borderRadius: 20, fontSize: 14, fontWeight: 700,
                background: meta.color + '22', color: meta.color, border: `1px solid ${meta.color}44`,
              }}>
                {meta.emoji} Kulit {meta.label}
              </span>
              <span style={{
                fontSize: 22, fontWeight: 800,
                color: confidenceColor(item.confidence),
              }}>
                {Math.round(item.confidence * 100)}%
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'transparent', border: '1px solid #1e2035',
              color: '#64748b', width: 32, height: 32, borderRadius: 8,
              cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >✕</button>
        </div>

        {/* Image */}
        {item.image_url && (
          <div style={{ marginBottom: 20, borderRadius: 12, overflow: 'hidden', border: '1px solid #1e2035' }}>
            <img
              src={`${BASE_URL}${item.image_url}`}
              alt="Foto analisis"
              style={{ width: '100%', maxHeight: 200, objectFit: 'cover', display: 'block' }}
              onError={e => e.target.style.display = 'none'}
            />
          </div>
        )}

        {/* Treatment */}
        <div style={{ background: '#0f1117', borderRadius: 12, padding: 16, marginBottom: 16, border: '1px solid #1e2035' }}>
          <p style={{ fontSize: 11, color: '#64748b', marginBottom: 8, letterSpacing: 1 }}>REKOMENDASI TREATMENT</p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 28 }}>💊</span>
            <div>
              <p style={{ fontWeight: 700, fontSize: 16 }}>{item.treatment}</p>
              {item.alternatives?.length > 0 && (
                <p style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                  Alternatif: {Array.isArray(item.alternatives) ? item.alternatives.join(', ') : item.alternatives}
                </p>
              )}
            </div>
          </div>
          {item.description && (
            <p style={{ fontSize: 13, color: '#94a3b8', marginTop: 12, lineHeight: 1.6, borderTop: '1px solid #1e2035', paddingTop: 12 }}>
              {item.description}
            </p>
          )}
        </div>

        {/* All scores */}
        {allScores && (
          <div style={{ background: '#0f1117', borderRadius: 12, padding: 16, marginBottom: 16, border: '1px solid #1e2035' }}>
            <p style={{ fontSize: 11, color: '#64748b', marginBottom: 12, letterSpacing: 1 }}>PROBABILITAS PER KELAS</p>
            {Object.entries(allScores).map(([cls, score]) => {
              const m = SKIN_META[cls]
              const pct = (score * 100).toFixed(1)
              return (
                <div key={cls} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                    <span>{m?.emoji} {m?.label || cls}</span>
                    <span style={{ color: m?.color || '#818cf8', fontWeight: 600 }}>{pct}%</span>
                  </div>
                  <div style={{ height: 6, background: '#1e2035', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{
                      width: `${pct}%`, height: '100%',
                      background: m?.color || '#818cf8', borderRadius: 3,
                    }} />
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Date */}
        <p style={{ fontSize: 12, color: '#475569', textAlign: 'center' }}>🕐 {date}</p>
      </div>
    </div>
  )
}

export default function PredictionHistory() {
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(null)
  const [deleting, setDeleting] = useState(null)

  useEffect(() => { loadHistory() }, [])

  const loadHistory = async () => {
    try {
      const res = await api.get('/predict/history/user')
      setHistory(res.data.predictions || [])
    } catch {
      toast.error('Gagal memuat riwayat')
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Hapus riwayat analisis ini?')) return
    setDeleting(id)
    try {
      await api.delete(`/predict/history/${id}`)
      setHistory(prev => prev.filter(h => h.id !== id))
      toast.success('Riwayat dihapus')
    } catch {
      toast.error('Gagal menghapus')
    } finally {
      setDeleting(null)
    }
  }

  if (loading) return (
    <div className="card" style={{ textAlign: 'center', padding: 40 }}>
      <p style={{ color: '#64748b' }}>Memuat riwayat...</p>
    </div>
  )

  if (history.length === 0) return (
    <div className="card" style={{ textAlign: 'center', padding: 40 }}>
      <div style={{ fontSize: 48, marginBottom: 16 }}>📋</div>
      <h3 style={{ marginBottom: 8 }}>Belum Ada Riwayat</h3>
      <p style={{ color: '#64748b' }}>Lakukan analisis kulit untuk melihat riwayat di sini</p>
    </div>
  )

  return (
    <>
      {selected && <DetailModal item={selected} onClose={() => setSelected(null)} />}

      <div className="card">
        <h3 className="card-title">Riwayat Analisis Anda</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {history.map(item => {
            const meta = SKIN_META[item.class] || { label: item.class, emoji: '🔬', color: '#818cf8' }
            const date = new Date(item.date).toLocaleString('id-ID', {
              day: '2-digit', month: 'short', year: 'numeric',
              hour: '2-digit', minute: '2-digit'
            })

            return (
              <div
                key={item.id}
                style={{
                  display: 'flex', alignItems: 'center', gap: 16, padding: 16,
                  background: '#0f1117', border: '1px solid #1e2035',
                  borderRadius: 12, transition: 'all 0.2s',
                }}
                onMouseEnter={e => e.currentTarget.style.borderColor = meta.color + '44'}
                onMouseLeave={e => e.currentTarget.style.borderColor = '#1e2035'}
              >
                <div style={{
                  width: 60, height: 60, borderRadius: 12,
                  background: meta.color + '22', border: `2px solid ${meta.color}44`,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: 28, flexShrink: 0, overflow: 'hidden', position: 'relative',
                }}>
                  {item.image_url ? (
                    <ImageWithFallback
                      src={`${BASE_URL}${item.image_url}`}
                      alt={meta.label}
                      fallback={meta.emoji}
                    />
                  ) : (
                    <span>{meta.emoji}</span>
                  )}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                    <span style={{ fontWeight: 700, fontSize: 16 }}>Kulit {meta.label}</span>
                    <span style={{
                      padding: '2px 8px', borderRadius: 6, fontSize: 12, fontWeight: 600,
                      background: confidenceColor(item.confidence) + '22',
                      color: confidenceColor(item.confidence),
                    }}>
                      {Math.round(item.confidence * 100)}%
                    </span>
                  </div>
                  <p style={{ fontSize: 13, color: '#64748b', marginBottom: 4 }}>
                    Treatment: {item.treatment}
                  </p>
                  <p style={{ fontSize: 12, color: '#475569' }}>{date}</p>
                </div>
                <button
                  className="btn-secondary"
                  style={{ padding: '8px 16px', fontSize: 13, whiteSpace: 'nowrap' }}
                  onClick={() => setSelected(item)}
                >
                  Detail
                </button>
                <button
                  style={{
                    padding: '8px 10px', fontSize: 13, whiteSpace: 'nowrap',
                    background: 'transparent', border: '1px solid #374151',
                    borderRadius: 8, color: '#94a3b8', cursor: 'pointer',
                    opacity: deleting === item.id ? 0.5 : 1,
                    transition: 'all 0.2s',
                  }}
                  disabled={deleting === item.id}
                  onClick={() => handleDelete(item.id)}
                  onMouseEnter={e => { e.currentTarget.style.borderColor = '#ef4444'; e.currentTarget.style.color = '#ef4444' }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor = '#374151'; e.currentTarget.style.color = '#94a3b8' }}
                  title="Hapus riwayat"
                >
                  🗑️
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </>
  )
}
