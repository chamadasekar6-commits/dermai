import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import toast from 'react-hot-toast'

export default function Navbar() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const loc = useLocation()

  const handleLogout = () => {
    logout()
    toast.success('Berhasil keluar')
    navigate('/')
  }

  return (
    <nav className="navbar">
      <div className="navbar-brand">
        <div className="brand-icon">DA</div>
        <span className="brand-name">Derm<em>AI</em></span>
      </div>

      <div className="navbar-links">
        <Link to="/" className={`nav-link ${loc.pathname === '/' ? 'active' : ''}`}>
          Analisis Kulit
        </Link>
        {user?.role === 'admin' && (
          <Link to="/admin" className={`nav-link ${loc.pathname === '/admin' ? 'active' : ''}`}>
            Admin Panel
          </Link>
        )}
      </div>

      <div className="navbar-right">
        {user ? (
          <>
            <span className="role-badge">
              {user.role === 'admin' ? '⚡' : '👤'} {user.full_name}
            </span>
            <button className="btn-ghost" onClick={handleLogout}>Keluar</button>
          </>
        ) : (
          <>
            <span className="role-badge">👁 Tamu</span>
            <Link to="/login" className="btn-primary btn-sm">Masuk</Link>
          </>
        )}
      </div>
    </nav>
  )
}
