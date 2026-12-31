import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: {
      '/api': 'http://127.0.0.1:3880',
      '/inbox': 'http://127.0.0.1:3880',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 1200,
    // v0.16：主入口（明山区 · 本溪二高）+ 平山区三校片区独立可玩入口（相对 base，子路径静态托管可直接访问 pingshan.html）
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        pingshan: resolve(__dirname, 'pingshan.html'),
      },
    },
  },
});
