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
        manualChunks: {
          openchemlib: ['openchemlib'],
          react: ['react', 'react-dom'],
        },
      },
    },
  },
});
