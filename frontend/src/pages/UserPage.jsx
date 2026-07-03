import { useState, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import toast from 'react-hot-toast'
import { predictAPI } from '../services/api'
import { useAuth } from '../context/AuthContext'
import PredictionHistory from '../components/PredictionHistory'

const SKIN_META = {
  penuaan:    { label: 'Penuaan',           emoji: '⏳', color: '#f59e0b' },
  normal:     { label: 'Normal',            emoji: '✨', color: '#22c55e' },
  kering:     { label: 'Kering',            emoji: '🌵', color: '#2dd4bf' },
  dermatitis: { label: 'Dermatitis Perioral',emoji: '🔴', color: '#f472b6' },
  berminyak:  { label: 'Berminyak',         emoji: '💧', color: '#818cf8' },
  berjerawat: { label: 'Berjerawat',        emoji: '🔵', color: '#f87171' },
}

function ConfidenceBar({ label, value, color }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
        <span>{label}</span>
        <span style={{ color: '#94a3b8' }}>{(value * 100).toFixed(1)}%</span>
      </div>
      <div style={{ height: 6, background: '#1e2035', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${value * 100}%`, height: '100%', background: color, borderRadius: 3, transition: 'width 0.8s ease' }} />
      </div>
    </div>
  )
}

function ResultCard({ result }) {
  const meta = SKIN_META[result.class] || { label: result.class, emoji: '🔬', color: '#818cf8' }
  const pct  = Math.round(result.confidence * 100)

  // Dynamic confidence color
  const confColor = pct >= 60 ? '#22c55e' : pct >= 40 ? '#f59e0b' : '#f87171'
  const confLabel = pct >= 60 ? 'Tinggi' : pct >= 40 ? 'Sedang' : 'Rendah'

  return (
    <div className="result-wrapper">
      {/* Header */}
      <div className="result-header">
        <div>
          <p className="result-subtitle">HASIL ANALISIS CNN MobileNetV2</p>
          <span className="result-badge" style={{ background: meta.color + '25', color: meta.color, border: `1px solid ${meta.color}55` }}>
            {meta.emoji} Kulit {meta.label}
          </span>
        </div>
        <div style={{ textAlign: 'right' }}>
          <p style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>CONFIDENCE</p>
          <p style={{ fontSize: 36, fontWeight: 800, color: confColor, lineHeight: 1 }}>{pct}%</p>
          <p style={{ fontSize: 11, color: confColor, marginTop: 4, fontWeight: 600 }}>{confLabel}</p>
        </div>
      </div>

      {/* Treatment */}
      <div className="result-section">
        <p className="section-label">REKOMENDASI UTAMA</p>
        <div className="treatment-main" style={{ borderColor: meta.color + '44' }}>
          <span style={{ fontSize: 28 }}>💊</span>
          <div>
            <p style={{ fontWeight: 700, fontSize: 18 }}>{result.treatment}</p>
            <p style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>Treatment primer untuk kulit {meta.label.toLowerCase()}</p>
          </div>
        </div>

        <p className="section-label" style={{ marginTop: 16 }}>ALTERNATIF TREATMENT</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {result.alternatives.map((alt, i) => (
            <span key={i} className="alt-chip">⚗ {alt}</span>
          ))}
        </div>

        {result.description && (
          <div className="desc-box">{result.description}</div>
        )}
      </div>

      {/* All scores */}
      {result.all_scores && (
        <div className="result-section" style={{ borderTop: '1px solid #1e2035', paddingTop: 20 }}>
          <p className="section-label">PROBABILITAS PER KELAS</p>
          {Object.entries(result.all_scores)
            .sort(([,a], [,b]) => b - a)
            .map(([cls, score]) => {
              const m   = SKIN_META[cls]
              const isTop = cls === result.class
              return (
                <ConfidenceBar
                  key={cls}
                  label={`${m?.emoji || '🔬'} ${m?.label || cls}${isTop ? ' ✓' : ''}`}
                  value={score}
                  color={isTop ? (m?.color || '#818cf8') : '#334155'}
                />
              )
            })}
        </div>
      )}

      <div className="warning-box">
        ⚠️ Hasil ini bersifat informatif. Konsultasikan dengan dokter spesialis kulit untuk diagnosis dan penanganan yang tepat.
      </div>
    </div>
  )
}

export default function UserPage() {
  const { user } = useAuth()
  const [imageFile, setImageFile] = useState(null)
  const [imageURL, setImageURL] = useState(null)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)

  const onDrop = useCallback((accepted) => {
    const file = accepted[0]
    if (!file) return
    setImageFile(file)
    setImageURL(URL.createObjectURL(file))
    setResult(null)
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': ['.jpg', '.jpeg', '.png', '.webp'] },
    maxFiles: 1,
    maxSize: 10 * 1024 * 1024,
  })

  const handleAnalyze = async () => {
    if (!imageFile) return
    setLoading(true)
    try {
      const data = await predictAPI.predict(imageFile)
      setResult(data)
    } catch (err) {
      const msg = err.response?.data?.detail || 'Gagal melakukan analisis. Pastikan backend berjalan.'
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  const handleClear = () => {
    setImageFile(null)
    setImageURL(null)
    setResult(null)
  }

  return (
    <div className="page">
      {/* Hero */}
      <div className="hero">
        <div className="hero-badge">🧬 MobileNetV2 CNN · TensorFlow/Keras</div>
        <h1>Kenali <em>Jenis Kulitmu</em><br />dengan Kecerdasan AI</h1>
        <p>Upload foto wajah — model CNN akan mengklasifikasi jenis kulit dan memberikan rekomendasi treatment yang tepat.</p>
        {!user && (
          <div className="guest-notice">
            👁 Anda masuk sebagai tamu · <a href="/login">Login</a> untuk menyimpan riwayat analisis
          </div>
        )}
      </div>

      <div className="content-narrow">
        {/* Upload */}
        {!imageURL ? (
          <div {...getRootProps()} className={`dropzone ${isDragActive ? 'active' : ''}`}>
            <input {...getInputProps()} />
            <div className="drop-icon">📷</div>
            <h3>Upload Foto Wajah</h3>
            <p>Drag & drop atau klik untuk memilih<br /><span>JPG, PNG, WEBP · Maks. 10MB</span></p>
          </div>
        ) : (
          <div className="preview-box">
            <img src={imageURL} alt="Preview" className="preview-img" />
            <div className="preview-overlay">
              <button className="btn-primary" onClick={handleAnalyze} disabled={loading}>
                {loading ? '⟳ Menganalisis...' : '🔬 Analisis Sekarang'}
              </button>
              <button className="btn-secondary" onClick={handleClear}>Ganti Foto</button>
            </div>
          </div>
        )}

        {/* Loading state */}
        {loading && (
          <div className="loading-card">
            <div className="spinner" />
            <h3>Model CNN sedang memproses...</h3>
            <p>MobileNetV2 menganalisis gambar wajah Anda</p>
          </div>
        )}

        {/* Result */}
        {result && <ResultCard result={result} />}

        {/* History */}
        {user && <PredictionHistory />}
      </div>
    </div>
  )
}
