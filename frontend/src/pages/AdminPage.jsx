import { useState } from 'react'
import AdminDashboard from '../components/admin/AdminDashboard'
import AdminDataset from '../components/admin/AdminDataset'
import AdminTraining from '../components/admin/AdminTraining'
import AdminTrainingResults from '../components/admin/AdminTrainingResults'
import AdminKnowledge from '../components/admin/AdminKnowledge'

const TABS = [
  { key: 'dashboard', label: '📊 Dashboard' },
  { key: 'dataset',   label: '🗂 Dataset' },
  { key: 'training',  label: '🧠 Training Model' },
  { key: 'results',   label: '📈 Hasil Training' },
  { key: 'knowledge', label: '📚 Knowledge Base' },
]

export default function AdminPage() {
  const [tab, setTab] = useState('dashboard')

  return (
    <div className="admin-layout">
      {/* Sidebar */}
      <aside className="admin-sidebar">
        <div className="sidebar-title">PANEL ADMIN</div>
        {TABS.map(t => (
          <button
            key={t.key}
            className={`sidebar-item ${tab === t.key ? 'active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
        <div className="sidebar-status">
          <div className="sidebar-status-title">Status Sistem</div>
          <div className="status-row"><span className="dot green" />API: Online</div>
          <div className="status-row"><span className="dot green" />Model: Aktif</div>
          <div className="status-row"><span className="dot amber" />DB: Terhubung</div>
        </div>
      </aside>

      {/* Content */}
      <main className="admin-content">
        {tab === 'dashboard' && <AdminDashboard />}
        {tab === 'dataset'   && <AdminDataset />}
        {tab === 'training'  && <AdminTraining />}
        {tab === 'results'   && <AdminTrainingResults />}
        {tab === 'knowledge' && <AdminKnowledge />}
      </main>
    </div>
  )
}
