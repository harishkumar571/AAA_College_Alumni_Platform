import { Toaster } from 'react-hot-toast'

function ToastViewport() {
  return <Toaster position="top-right" toastOptions={{ duration: 3800, className: 'app-toast' }} />
}

export default ToastViewport
