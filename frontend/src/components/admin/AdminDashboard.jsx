import { useState, useEffect } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import toast from 'react-hot-toast'
import { datasetAPI, trainingAPI } from '../../services/api'
import api from '../../services/api'

const COLORS = ['#f87171', '#818cf8', '#2dd4bf', '#22c55e']
// Alphabetical order matching ImageFolder
const SKIN_CLASSES = ['berjerawat', 'berminyak', 'kering', 'normal']
const CLASS_LABELS = { berjerawat: 'Berjerawat', berminyak: 'Berminyak', kering: 'Kering', normal: 'Normal' }

export default function AdminDashboard() {
  const [stats, setStats] = useState({
    totalPredictions: 0,
    totalDataset: 0,
    totalUsers: 0,
    modelAccuracy: null,
    predictionsByClass: [],
    recentPredictions: []
  })

  useEffect(() => {
    loadStats()
  }, [])

  const loadStats = async () => {
    try {
      // Fetch dataset stats
      const datasetData = await datasetAPI.list()
      const totalDataset = datasetData.total || 0
      const predictionsByClass = SKIN_CLASSES.map((cls, i) => ({
        name: CLASS_LABELS[cls],
        value: datasetData.stats?.[cls] || 0,
      }))

      // Fetch training history for accuracy
      let modelAccuracy = null
      try {
        const history = await trainingAPI.history()
        const sessions = Array.isArray(history) ? history : (history.sessions || [])
        // Ambil sesi done dengan val_accuracy TERTINGGI
        const doneSessions = sessions.filter(s => s.status === 'done' && s.val_accuracy != null)
        if (doneSessions.length > 0) {
          const best = doneSessions.reduce((a, b) => a.val_accuracy > b.val_accuracy ? a : b)
          modelAccuracy = (best.val_accuracy * 100).toFixed(1)
        }
      } catch {}

      // Fetch predictions
      let totalPredictions = 0
      let recentPredictions = []
      try {
        const predRes = await api.get('/predict/history')
        totalPredictions = predRes.data.total || 0
        recentPredictions = (predRes.data.predictions || []).slice(0, 5).map(p => ({
          id: p.id,
          class: p.predicted_class,
          confidence: p.confidence,
          date: new Date(p.created_at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }),
        }))
      } catch {}

      // Fetch user count
      let totalUsers = 0
      try {
        const userRes = await api.get('/auth/users')
        totalUsers = userRes.data.total || 0
      } catch {}

      setStats({ totalPredictions, totalDataset, totalUsers, modelAccuracy, predictionsByClass, recentPredictions })
    } catch (err) {
      toast.error('Gagal memuat statistik')
    }
  }

  return (
    <div>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Dashboard Analytics</h2>
          <p className="panel-sub">Ringkasan performa sistem dan statistik penggunaan</p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="stat-row">
        <div className="stat-box">
          <div className="stat-val accent">{stats.totalPredictions}</div>
          <div className="stat-lbl">Total Prediksi</div>
        </div>
        <div className="stat-box">
          <div className="stat-val teal">{stats.totalDataset}</div>
          <div className="stat-lbl">Dataset Images</div>
        </div>
        <div className="stat-box">
          <div className="stat-val green">{stats.totalUsers}</div>
          <div className="stat-lbl">Total Users</div>
        </div>
        <div className="stat-box">
          <div className="stat-val amber">{stats.modelAccuracy != null ? `${stats.modelAccuracy}%` : '—'}</div>
          <div className="stat-lbl">Model Accuracy</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginBottom: 24 }}>
        {/* Predictions by Class */}
        <div className="card">
          <h3 className="card-title">Distribusi Dataset per Kelas</h3>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={stats.predictionsByClass}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e2035" />
              <XAxis dataKey="name" stroke="#64748b" />
              <YAxis stroke="#64748b" />
              <Tooltip 
                contentStyle={{ background: '#0f1117', border: '1px solid #1e2035', borderRadius: 8 }}
                labelStyle={{ color: '#e2e8f0' }}
              />
              <Bar dataKey="value" fill="#818cf8" radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Pie Chart */}
        <div className="card">
          <h3 className="card-title">Proporsi Dataset per Kelas</h3>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={stats.predictionsByClass}
                cx="50%"
                cy="50%"
                labelLine={false}
                label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                outerRadius={100}
                fill="#8884d8"
                dataKey="value"
              >
                {stats.predictionsByClass.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip 
                contentStyle={{ background: '#0f1117', border: '1px solid #1e2035', borderRadius: 8 }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Recent Predictions */}
      <div className="card">
        <h3 className="card-title">Prediksi Terbaru</h3>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid #1e2035' }}>
              <th style={{ padding: 12, textAlign: 'left', color: '#64748b', fontSize: 13 }}>ID</th>
              <th style={{ padding: 12, textAlign: 'left', color: '#64748b', fontSize: 13 }}>Kelas</th>
              <th style={{ padding: 12, textAlign: 'left', color: '#64748b', fontSize: 13 }}>Confidence</th>
              <th style={{ padding: 12, textAlign: 'left', color: '#64748b', fontSize: 13 }}>Waktu</th>
            </tr>
          </thead>
          <tbody>
            {stats.recentPredictions.map(pred => (
              <tr key={pred.id} style={{ borderBottom: '1px solid #1e2035' }}>
                <td style={{ padding: 12, fontSize: 14 }}>#{pred.id}</td>
                <td style={{ padding: 12, fontSize: 14 }}>
                  <span className="alt-chip">{pred.class}</span>
                </td>
                <td style={{ padding: 12, fontSize: 14 }}>{(pred.confidence * 100).toFixed(1)}%</td>
                <td style={{ padding: 12, fontSize: 14, color: '#64748b' }}>{pred.date}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
