import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    // The monorepo has a root node_modules tree and workspace-local packages.
    // Keep React Router, application components and ReactDOM on one hook dispatcher.
    dedupe: ['react', 'react-dom'],
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 5173,
    strictPort: true,
  },
  devtools: false,
  plugins: [react(), tailwindcss()],
})
