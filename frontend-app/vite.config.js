import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: [
      'pipefish-discrete-oryx.ngrok-free.app',
      '.ngrok-free.app' // supaya aman kalau URL ngrok berubah-ubah
    ]
  }
})