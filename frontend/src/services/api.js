import axios from 'axios'

function readCookie(name) {
  const prefix = `${name}=`
  const value = document.cookie.split('; ').find((cookie) => cookie.startsWith(prefix))
  return value ? decodeURIComponent(value.slice(prefix.length)) : undefined
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : 'http://localhost:5000/api'),
  headers: { Accept: 'application/json' },
  withCredentials: true,
  timeout: 15000,
})

api.interceptors.request.use((config) => {
  if (['post', 'put', 'patch', 'delete'].includes(config.method?.toLowerCase())) {
    const csrfToken = readCookie('csrfToken')
    if (csrfToken) config.headers.set('X-CSRF-Token', csrfToken)
  }
  return config
})

let refreshPromise
api.interceptors.response.use((response) => response, async (error) => {
  const request = error.config
  const endpoint = request?.url ?? ''
  if (error.response?.status !== 401 || !request || request._retried || endpoint.includes('/auth/login') || endpoint.includes('/auth/register') || endpoint.includes('/auth/refresh') || endpoint.includes('/auth/me')) {
    return Promise.reject(error)
  }
  request._retried = true
  try {
    refreshPromise ??= api.post('/auth/refresh').finally(() => { refreshPromise = undefined })
    await refreshPromise
    return api(request)
  } catch (refreshError) {
    return Promise.reject(refreshError)
  }
})

export default api
