import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  const target = env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3001';
  return {
    plugins: [react()],
    envDir: root,
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/health': target,
        '/api': target,
        '/socket.io': { target, ws: true },
      },
    },
  };
});
