import { createContext, useContext, useState, useEffect } from 'react'
import { authAPI } from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('dermai_token')
    if (token) {
      authAPI.me()
        .then(setUser)
        .catch(() => localStorage.removeItem('dermai_token'))
        .finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [])

  const login = async (email, password) => {
    const data = await authAPI.login(email, password)
    localStorage.setItem('dermai_token', data.access_token)
    setUser(data.user)
    return data.user
  }

  const register = async (email, fullName, password) => {
    const data = await authAPI.register(email, fullName, password)
    localStorage.setItem('dermai_token', data.access_token)
    setUser(data.user)
    return data.user
  }

  const logout = () => {
    localStorage.removeItem('dermai_token')
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
