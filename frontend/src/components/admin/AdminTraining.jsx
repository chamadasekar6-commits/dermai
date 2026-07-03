import { useState, useEffect, useRef } from 'react'
import toast from 'react-hot-toast'
import { trainingAPI } from '../../services/api'

export default function AdminTraining() {
  const [config, setConfig] = useState({ epochs: 20, batch_size: 32, lr: 0.001 })
  const [status, setStatus] = useState('idle')   // idle | running | done | failed
  const [metrics, setMetrics] = useState({ epoch: 0, accuracy: 0, val_accuracy: 0, loss: 0, val_loss: 0 })
  const [logs, setLogs] = useState([])
  const [modelExists, setModelExists] = useState(false)
  const [history, setHistory] = useState([])
  const logRef = useRef(null)
  const esRef = useRef(null)

  useEffect(() => {
    trainingAPI.status().then(s => {
      setModelExists(s.model_exists)
      if (s.running) setStatus('running')
    }).catch(() => {})
    trainingAPI.history().then(setHistory).catch(() => {})
  }, [])

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [logs])

  const addLog = (msg, type = '') => {
    const ts = new Date().toLocaleTimeString('id-ID')
    setLogs(prev => [...prev, { msg, type, ts }])
  }

  const startTraining = async () => {
    try {
      const res = await trainingAPI.start(config.epochs, config.batch_size, config.lr)
      setStatus('running')
      setLogs([])
      setMetrics({ epoch: 0, accuracy: 0, val_accuracy: 0, loss: 0, val_loss: 0 })
      addLog('[INFO] Training dimulai — MobileNetV2 pretrained ImageNet', '')
      addLog('[INFO] Fase 1: Melatih classification head (frozen base)...', '')

      // Open SSE stream
      const url = trainingAPI.streamURL(res.session_id)
      const es = new EventSource(url)
      esRef.current = es

      es.onmessage = (e) => {
        const data = JSON.parse(e.data)
        if (data.heartbeat) return

        if (data.status === 'done') {
          setStatus('done')
          setModelExists(true)
          addLog(`[OK] Training selesai! val_accuracy=${data.val_accuracy}`, 'ok')
          addLog(`[OK] Model disimpan → models/dermai_mobilenetv2.h5`, 'ok')
          toast.success('Training selesai! Model berhasil disimpan.')
          trainingAPI.history().then(setHistory).catch(() => {})
          es.close()
          return
        }

        if (data.error) {
          setStatus('failed')
          addLog(`[ERROR] ${data.error}`, 'err')
          toast.error('Training gagal: ' + data.error)
          es.close()
          return
        }

        // Epoch update
        setMetrics({
          epoch: data.epoch,
          accuracy: data.accuracy,
          val_accuracy: data.val_accuracy,
          loss: data.loss,
          val_loss: data.val_loss,
        })

        const phase = data.epoch <= 5 ? 'Phase1' : 'Phase2'
        addLog(
          `[${phase}][Epoch ${data.epoch}/${data.total_epochs}] acc=${data.accuracy} val_acc=${data.val_accuracy} loss=${data.loss} val_loss=${data.val_loss}`,
          data.epoch === data.total_epochs ? 'ok' : ''
        )
      }

      es.onerror = () => {
        setStatus('failed')
        addLog('[ERROR] Koneksi SSE terputus', 'err')
        es.close()
      }
    } catch (err) {
      const msg = err.response?.data?.detail || 'Gagal memulai training'
      toast.error(msg)
      addLog(`[ERROR] ${msg}`, 'err')
    }
  }

  const stopStream = () => {
    esRef.current?.close()
    setStatus('idle')
    addLog('[INFO] Stream dihentikan oleh user', 'warn')
  }

  const pct = config.epochs > 0 ? Math.round((metrics.epoch / config.epochs) * 100) : 0

  return (
    <div>
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Training Model CNN</h2>
          <p className="panel-sub">Fine-tuning MobileNetV2 dengan dataset kulit wajah</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          {status === 'running' && (
            <button className="btn-danger" onClick={stopStream}>⏹ Stop Training</button>
          )}
          <button
            className="btn-primary"
            onClick={startTraining}
            disabled={status === 'running'}
          >
            {status === 'running' ? '⟳ Training...' : status === 'done' ? '🔄 Retrain' : '▶ Mulai Training'}
          </button>
        </div>
      </div>

      {/* Model status */}
      <div className="card" style={{ marginBottom: 20, display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{
          width: 44, height: 44, borderRadius: 12,
          background: modelExists ? 'rgba(34,197,94,0.15)' : 'rgba(100,116,139,0.15)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22,
        }}>
          {modelExists ? '✅' : '🧠'}
        </div>
        <div>
          <div style={{ fontWeight: 600 }}>{modelExists ? 'Model Tersedia' : 'Model Belum Ditraining'}</div>
          <div style={{ fontSize: 13, color: '#64748b' }}>
            {modelExists ? 'models/dermai_mobilenetv2.h5 — siap digunakan untuk prediksi' : 'Upload dataset dan mulai training untuk menghasilkan model'}
          </div>
        </div>
      </div>

      {/* Config */}
      <div className="card" style={{ marginBottom: 20 }}>
        <h3 className="card-title">Konfigurasi Training</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Total Epochs</label>
            <input className="form-input" type="number" min={1} max={100} value={config.epochs}
              onChange={e => setConfig(p => ({ ...p, epochs: +e.target.value }))}
              disabled={status === 'running'} />
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Batch Size</label>
            <input className="form-input" type="number" min={8} max={128} step={8} value={config.batch_size}
              onChange={e => setConfig(p => ({ ...p, batch_size: +e.target.value }))}
              disabled={status === 'running'} />
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Learning Rate</label>
            <input className="form-input" type="number" step={0.0001} min={0.0001} max={0.01} value={config.lr}
              onChange={e => setConfig(p => ({ ...p, lr: +e.target.value }))}
              disabled={status === 'running'} />
          </div>
        </div>
        <div style={{ marginTop: 16, padding: '12px 16px', background: '#0f1117', borderRadius: 10, fontSize: 13, color: '#64748b', lineHeight: 1.8 }}>
          🏗 Arsitektur: MobileNetV2 (ImageNet) &nbsp;|&nbsp;
          🎯 Optimizer: Adam &nbsp;|&nbsp;
          📊 Loss: Categorical Crossentropy &nbsp;|&nbsp;
          📐 Input: 224×224 RGB &nbsp;|&nbsp;
          🏷 Output: Softmax (6 kelas)
        </div>
      </div>

      {/* Progress */}
      {status !== 'idle' && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 className="card-title">Progress Training</h3>

          {/* Metrics grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
            {[
              { label: 'Epoch', val: `${metrics.epoch}/${config.epochs}`, color: '#818cf8' },
              { label: 'Accuracy', val: `${(metrics.accuracy * 100).toFixed(1)}%`, color: '#22c55e' },
              { label: 'Val Accuracy', val: `${(metrics.val_accuracy * 100).toFixed(1)}%`, color: '#2dd4bf' },
              { label: 'Loss', val: metrics.loss.toFixed(4), color: '#f87171' },
            ].map(m => (
              <div key={m.label} style={{ background: '#0f1117', borderRadius: 10, padding: 16, textAlign: 'center' }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: m.color, fontFamily: 'inherit' }}>{m.val}</div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{m.label}</div>
              </div>
            ))}
          </div>

          {/* Progress bar */}
          <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b' }}>
            <span>Progres Training</span><span>{pct}%</span>
          </div>
          <div style={{ height: 8, background: '#0f1117', borderRadius: 4, overflow: 'hidden', marginBottom: 16 }}>
            <div style={{
              width: `${pct}%`, height: '100%',
              background: 'linear-gradient(90deg, #818cf8, #2dd4bf)',
              borderRadius: 4, transition: 'width 0.4s',
            }} />
          </div>

          {/* Log terminal */}
          <div ref={logRef} style={{
            background: '#060810', border: '1px solid #1e2035', borderRadius: 10,
            padding: 16, fontFamily: 'monospace', fontSize: 12,
            color: '#2dd4bf', height: 220, overflowY: 'auto',
          }}>
            {logs.map((l, i) => (
              <div key={i} style={{
                marginBottom: 3,
                color: l.type === 'ok' ? '#22c55e' : l.type === 'err' ? '#f87171' : l.type === 'warn' ? '#f59e0b' : '#2dd4bf'
              }}>
                [{l.ts}] {l.msg}
              </div>
            ))}
            {status === 'running' && <div style={{ opacity: 0.5 }}>█ menunggu epoch berikutnya...</div>}
          </div>
        </div>
      )}

      {/* History */}
      {history.length > 0 && (
        <div className="card">
          <h3 className="card-title">Riwayat Training</h3>
          <table className="kb-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>ID</th><th>Status</th><th>Epochs</th><th>Val Accuracy</th><th>Val Loss</th><th>Waktu</th>
              </tr>
            </thead>
            <tbody>
              {history.map(h => (
                <tr key={h.id}>
                  <td>#{h.id}</td>
                  <td>
                    <span style={{
                      padding: '3px 10px', borderRadius: 20, fontSize: 12,
                      background: h.status === 'done' ? 'rgba(34,197,94,0.1)' : 'rgba(248,113,113,0.1)',
                      color: h.status === 'done' ? '#22c55e' : '#f87171',
                    }}>{h.status}</span>
                  </td>
                  <td>{h.epochs}</td>
                  <td>{h.val_accuracy ? (h.val_accuracy * 100).toFixed(2) + '%' : '-'}</td>
                  <td>{h.val_loss?.toFixed(4) || '-'}</td>
                  <td style={{ fontSize: 12, color: '#64748b' }}>{h.started_at ? new Date(h.started_at).toLocaleString('id-ID') : '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
