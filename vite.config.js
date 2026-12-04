import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiPort = process.env.API_PORT || env.API_PORT || '3001';

  return {
    root: 'frontend',
    build: {
      outDir: '../dist',
      emptyOutDir: true
    },
    server: {
      proxy: {
        '/api': `http://localhost:${apiPort}`
      }
    }
  };
});
