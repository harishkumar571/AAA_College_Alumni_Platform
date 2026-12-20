import axios from 'axios'

function readCookie(name) {
  const prefix = `${name}=`
  const entry = document.cookie.split('; ').find((cookie) => cookie.startsWith(prefix))
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : undefined
}

const adminApi = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: { Accept: 'application/json' },
  withCredentials: true,
  timeout: 15000,
})

adminApi.interceptors.request.use((config) => {
  if (['post', 'put', 'patch', 'delete'].includes(config.method?.toLowerCase())) {
    const csrfToken = readCookie('adminCsrfToken')
    if (csrfToken) config.headers.set('X-CSRF-Token', csrfToken)
  }
  return config
})

let refreshPromise
adminApi.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config
    const url = request?.url ?? ''
    if (
      error.response?.status !== 401 ||
      !request ||
      request._retried ||
      url.includes('/admin/auth/login') ||
      url.includes('/admin/auth/refresh') ||
      url.includes('/admin/auth/me')
    ) {
      return Promise.reject(error)
    }

    request._retried = true
    try {
      refreshPromise ??= adminApi.post('/admin/auth/refresh').finally(() => {
        refreshPromise = undefined
      })
      await refreshPromise
      return adminApi(request)
    } catch (refreshError) {
      return Promise.reject(refreshError)
    }
  },
)

export default adminApi
