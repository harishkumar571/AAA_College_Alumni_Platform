import api from './api.js'

export async function uploadImage(file) {
  const body = new FormData()
  body.append('image', file)
  const response = await api.post('/media/images', body)
  return response.data
}
