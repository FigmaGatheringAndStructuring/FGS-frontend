import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// /api 요청은 Axum 백엔드(기본 3000번 포트)로 넘긴다.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
})
