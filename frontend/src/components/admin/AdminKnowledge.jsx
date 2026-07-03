import { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import { treatmentAPI } from '../../services/api'

const SKIN_CLASSES = [
  { key: 'penuaan',    label: 'Penuaan',            emoji: '⏳', color: '#f59e0b' },
  { key: 'normal',     label: 'Normal',              emoji: '✨', color: '#22c55e' },
  { key: 'kering',     label: 'Kering',              emoji: '🌵', color: '#2dd4bf' },
  { key: 'dermatitis', label: 'Dermatitis Perioral', emoji: '🔴', color: '#f472b6' },
  { key: 'berminyak',  label: 'Berminyak',           emoji: '💧', color: '#818cf8' },
  { key: 'berjerawat', label: 'Berjerawat',          emoji: '🔵', color: '#f87171' },
]

const emptyForm = { skin_class: 'penuaan', label: '', main_treatment: '', alternatives: '', description: '' }

function Modal({ editItem, onClose, onSaved }) {
  const [form, setForm] = useState(editItem
    ? { ...editItem, alternatives: editItem.alternatives_raw || '' }
    : { ...emptyForm }
  )
  const [saving, setSaving] = useState(false)
  const set = (k, v) => setForm(p => ({ ...p, [k]: v }))

  const handleSave = async () => {
    if (!form.main_treatment.trim()) { toast.error('Treatment utama wajib diisi'); return }
    setSaving(true)
    try {
      if (editItem) {
        await treatmentAPI.update(editItem.id, {
          label: form.label,
          main_treatment: form.main_treatment,
          alternatives: form.alternatives,
          description: form.description,
        })
        toast.success('Knowledge base diperbarui')
      } else {
        await treatmentAPI.create(form)
        toast.success('Knowledge base ditambahkan')
      }
      onSaved()
      onClose()
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Gagal menyimpan')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-bg" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <h3>{editItem ? 'Edit' : 'Tambah'} Knowledge Base</h3>

        {!editItem && (
          <div className="form-group">
            <label className="form-label">Jenis Kulit</label>
            <select className="form-input form-select" value={form.skin_class} onChange={e => set('skin_class', e.target.value)}>
              {SKIN_CLASSES.map(sc => <option key={sc.key} value={sc.key}>{sc.emoji} {sc.label}</option>)}
            </select>
          </div>
        )}

        <div className="form-group">
          <label className="form-label">Label Tampilan</label>
          <input className="form-input" placeholder="cth: Dermatitis Perioral" value={form.label}
            onChange={e => set('label', e.target.value)} />
        </div>

        <div className="form-group">
          <label className="form-label">Treatment Utama <span style={{ color: '#f87171' }}>*</span></label>
          <input className="form-input" placeholder="cth: Facial Anti Aging" value={form.main_treatment}
            onChange={e => set('main_treatment', e.target.value)} />
        </div>

        <div className="form-group">
          <label className="form-label">Alternatif Treatment <span style={{ color: '#64748b', fontSize: 11 }}>(pisahkan koma)</span></label>
          <input className="form-input" placeholder="cth: DNA Salmon, Laser Glow" value={form.alternatives}
            onChange={e => set('alternatives', e.target.value)} />
        </div>

        <div className="form-group">
          <label className="form-label">Deskripsi</label>
          <textarea className="form-input" rows={3} placeholder="Deskripsi singkat kondisi kulit..."
            value={form.description} onChange={e => set('description', e.target.value)}
            style={{ resize: 'vertical' }} />
        </div>

        <div className="modal-actions">
          <button className="btn-secondary" onClick={onClose}>Batal</button>
          <button className="btn-primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function AdminKnowledge() {
  const [items, setItems] = useState([])
  const [showModal, setShowModal] = useState(false)
  const [editItem, setEditItem] = useState(null)

  const load = () => treatmentAPI.list().then(setItems).catch(() => toast.error('Gagal memuat knowledge base'))

  useEffect(() => { load() }, [])

  const handleDelete = async (id) => {
    if (!confirm('Hapus data ini dari knowledge base?')) return
    try {
      await treatmentAPI.delete(id)
      toast.success('Data dihapus')
      load()
    } catch {
      toast.error('Gagal menghapus')
    }
  }

  const openEdit = (item) => { setEditItem(item); setShowModal(true) }
  const openAdd = () => { setEditItem(null); setShowModal(true) }

  return (
    <div>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Knowledge Base</h2>
          <p className="panel-sub">Kelola mapping jenis kulit → treatment utama → alternatif</p>
        </div>
        <button className="btn-primary" onClick={openAdd}>+ Tambah Data</button>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="kb-table">
          <thead>
            <tr>
              <th>Jenis Kulit</th>
              <th>Treatment Utama</th>
              <th>Alternatif</th>
              <th>Deskripsi</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {items.map(item => {
              const sc = SKIN_CLASSES.find(s => s.key === item.skin_class) || {}
              return (
                <tr key={item.id}>
                  <td>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      padding: '4px 12px', borderRadius: 20, fontSize: 13, fontWeight: 500,
                      background: (sc.color || '#818cf8') + '20', color: sc.color || '#818cf8',
                      border: `1px solid ${(sc.color || '#818cf8')}44`,
                    }}>
                      {sc.emoji} {item.label || sc.label}
                    </span>
                  </td>
                  <td style={{ fontWeight: 500 }}>{item.main_treatment}</td>
                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                      {item.alternatives?.map((alt, i) => (
                        <span key={i} style={{
                          padding: '3px 10px', borderRadius: 20, fontSize: 12,
                          background: '#0f1117', border: '1px solid #1e2035', color: '#94a3b8',
                        }}>⚗ {alt}</span>
                      ))}
                    </div>
                  </td>
                  <td style={{ fontSize: 12, color: '#64748b', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.description || '-'}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button className="btn-secondary btn-sm" onClick={() => openEdit(item)}>Edit</button>
                      <button className="btn-danger btn-sm" onClick={() => handleDelete(item.id)}>Hapus</button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        {items.length === 0 && (
          <div className="empty-state">
            <div style={{ fontSize: 40, marginBottom: 12 }}>📚</div>
            <p>Knowledge base kosong. Tambahkan data treatment.</p>
          </div>
        )}
      </div>

      {showModal && (
        <Modal editItem={editItem} onClose={() => setShowModal(false)} onSaved={load} />
      )}
    </div>
  )
}
