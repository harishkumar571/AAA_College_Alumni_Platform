import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import adminApi from '../services/adminApi.js'

const AdminAuthContext = createContext(null)

export function AdminAuthProvider({ children }) {
  const [admin, setAdmin] = useState(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let active = true
    adminApi
      .get('/admin/auth/csrf')
      .then(() => adminApi.post('/admin/auth/refresh'))
      .then(({ data }) => {
        if (active) {
          setAdmin(data.user?.role === 'ADMIN' ? data.user : null)
        }
      })
      .catch(() => {
        if (active) setAdmin(null)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (credentials) => {
    await adminApi.get('/admin/auth/csrf')
    const { data } = await adminApi.post('/admin/auth/login', credentials)
    if (data.user?.role !== 'ADMIN') {
      throw new Error('Administrator access is required')
    }
    setAdmin(data.user)
    return data.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await adminApi.get('/admin/auth/csrf')
      await adminApi.post('/admin/auth/logout')
    } finally {
      setAdmin(null)
    }
  }, [])

  const value = useMemo(
    () => ({
      admin,
      isLoading,
      isAuthenticated: Boolean(admin && admin.role === 'ADMIN'),
      login,
      logout,
    }),
    [admin, isLoading, login, logout],
  )

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext)
  if (!ctx) throw new Error('useAdminAuth must be used inside AdminAuthProvider')
  return ctx
}
