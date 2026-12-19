import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api.js'
import { AuthContext } from './auth-context.js'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true
    api.get('/auth/csrf')
      .then(() => api.post('/auth/refresh'))
      .then(({ data }) => { if (active) setUser(data.user) })
      .catch(() => { if (active) setUser(null) })
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [])

  const login = useCallback(async (credentials) => {
    await api.get('/auth/csrf')
    const { data } = await api.post('/auth/login', credentials)
    setUser(data.user)
    return data.user
  }, [])

  const register = useCallback(async (details) => {
    await api.get('/auth/csrf')
    const { data } = await api.post('/auth/register', details)
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await api.get('/auth/csrf')
      await api.post('/auth/logout')
    } finally {
      setUser(null)
    }
  }, [])

  const value = useMemo(() => ({ user, isLoading, isAuthenticated: Boolean(user), login, register, logout, setUser }), [user, isLoading, login, register, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

