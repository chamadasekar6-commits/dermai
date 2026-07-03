import { useState } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useAuth } from '../context/AuthContext'

export default function LoginPage() {
  const { user, login, register } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState('login')
  const [form, setForm] = useState({ email: '', full_name: '', password: '' })
  const [loading, setLoading] = useState(false)

  if (user) return <Navigate to={user.role === 'admin' ? '/admin' : '/'} replace />

  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    try {
      if (tab === 'login') {
        const u = await login(form.email, form.password)
        toast.success(`Selamat datang, ${u.full_name}!`)
        navigate(u.role === 'admin' ? '/admin' : '/')
      } else {
        if (!form.full_name.trim()) { toast.error('Nama lengkap diperlukan'); return }
        const u = await register(form.email, form.full_name, form.password)
        toast.success(`Akun berhasil dibuat!`)
        navigate('/')
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Terjadi kesalahan')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-card">
        {/* Logo */}
        <div className="login-logo">
          <div className="login-logo-icon">DA</div>
          <h2>DermAI</h2>
          <p>Sistem Klasifikasi Kulit Wajah</p>
        </div>

        {/* Tabs */}
        <div className="login-tabs">
          <button className={`login-tab ${tab === 'login' ? 'active' : ''}`} onClick={() => setTab('login')}>Masuk</button>
          <button className={`login-tab ${tab === 'register' ? 'active' : ''}`} onClick={() => setTab('register')}>Daftar</button>
        </div>

        <form onSubmit={handleSubmit}>
          {tab === 'register' && (
            <div className="form-group">
              <label className="form-label">Nama Lengkap</label>
              <input className="form-input" type="text" placeholder="John Doe" value={form.full_name}
                onChange={e => set('full_name', e.target.value)} required />
            </div>
          )}
          <div className="form-group">
            <label className="form-label">Email</label>
            <input className="form-input" type="email" placeholder="email@contoh.com" value={form.email}
              onChange={e => set('email', e.target.value)} required />
          </div>
          <div className="form-group">
            <label className="form-label">Password</label>
            <input className="form-input" type="password" placeholder="Minimal 6 karakter" value={form.password}
              onChange={e => set('password', e.target.value)} minLength={6} required />
          </div>
          <button type="submit" className="btn-primary full-width" disabled={loading}>
            {loading ? 'Memproses...' : tab === 'login' ? 'Masuk' : 'Buat Akun'}
          </button>
        </form>

        <div className="login-hint">
          <strong>Demo Admin:</strong> admin@dermai.id / admin123
        </div>
      </div>
    </div>
  )
}
