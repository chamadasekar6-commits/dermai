import axios from 'axios'

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'

const api = axios.create({ baseURL: BASE_URL })

// Attach JWT token automatically
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('dermai_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// ─── Auth ────────────────────────────────────────────────
export const authAPI = {
  login: (email, password) =>
    api.post('/auth/login', { email, password }).then(r => r.data),

  register: (email, full_name, password) =>
    api.post('/auth/register', { email, full_name, password }).then(r => r.data),

  me: () => api.get('/auth/me').then(r => r.data),
}

// ─── Predict ─────────────────────────────────────────────
export const predictAPI = {
  predict: async (file) => {
    // Compress image before upload to reduce latency
    const compressed = await compressImage(file, 800)
    const form = new FormData()
    form.append('file', compressed, file.name)
    return api.post('/predict', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data)
  },
}

async function compressImage(file, maxSize = 800) {
  return new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const canvas = document.createElement('canvas')
      let { width, height } = img
      // Scale down if larger than maxSize
      if (width > maxSize || height > maxSize) {
        if (width > height) {
          height = Math.round(height * maxSize / width)
          width = maxSize
        } else {
          width = Math.round(width * maxSize / height)
          height = maxSize
        }
      }
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0, width, height)
      canvas.toBlob(blob => resolve(blob || file), 'image/jpeg', 0.85)
    }
    img.onerror = () => resolve(file)
    img.src = url
  })
}

// ─── Dataset ─────────────────────────────────────────────
export const datasetAPI = {
  list: (skinClass) =>
    api.get('/dataset', { params: skinClass ? { skin_class: skinClass } : {} }).then(r => r.data),

  upload: (skinClass, files) => {
    const form = new FormData()
    form.append('skin_class', skinClass)
    files.forEach(f => form.append('files', f))
    return api.post('/dataset/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then(r => r.data)
  },

  delete: (id) => api.delete(`/dataset/${id}`).then(r => r.data),
  deleteClass: (skinClass) => api.delete(`/dataset/class/${skinClass}`).then(r => r.data),
  deleteAll: () => api.delete(`/dataset`).then(r => r.data),
}

// ─── Training ────────────────────────────────────────────
export const trainingAPI = {
  start: (epochs, batchSize, lr) =>
    api.post('/train/start', null, {
      params: { epochs, batch_size: batchSize, learning_rate: lr },
    }).then(r => r.data),

  status: () => api.get('/train/status').then(r => r.data),
  history: () => api.get('/train/history').then(r => r.data),
  results: (sessionId) => api.get(`/train/results/${sessionId}`).then(r => r.data),

  streamURL: (sessionId) =>
    `${BASE_URL}/train/stream/${sessionId}?token=${localStorage.getItem('dermai_token')}`,
}

// ─── Treatment ───────────────────────────────────────────
export const treatmentAPI = {
  list: () => api.get('/treatment').then(r => r.data),

  create: (data) => api.post('/treatment', data).then(r => r.data),

  update: (id, data) => api.put(`/treatment/${id}`, data).then(r => r.data),

  delete: (id) => api.delete(`/treatment/${id}`).then(r => r.data),
}

export default api
