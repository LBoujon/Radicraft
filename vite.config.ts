import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: {
    exclude: ['openchemlib'],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/mathjax-full')) return 'mathjax';
          if (id.includes('node_modules/openchemlib')) return 'openchemlib';
          if (id.includes('node_modules/react')) return 'react';
        },
      },
    },
  },
});
