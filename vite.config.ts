import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// 개발 서버에서 /api 요청을 FGS-backend(Axum, 기본 127.0.0.1:8000)로 넘긴다.
// localhost 대신 127.0.0.1을 쓴다: Node가 localhost를 IPv6(::1)로 먼저 찾는데
// 백엔드는 기본적으로 IPv4(127.0.0.1)에서만 듣기 때문.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': env.DEV_BACKEND_URL || 'http://127.0.0.1:8000',
      },
    },
  }
})
