/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath, URL } from 'node:url';

// VITE_SINGLE_FILE=true bundles everything into one index.html (used for the
// shareable demo build: `npm run build:demo`).
const singleFile = process.env.VITE_SINGLE_FILE === 'true';

// VITE_BASE_PATH lets GitHub Pages serve the app from /<repo-name>/.
// Locally and on custom domains it defaults to "/".
export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: singleFile ? [react(), viteSingleFile()] : [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 1800,
    rollupOptions: {
      output: singleFile
        ? {}
        : {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
          charts: ['recharts'],
          pdf: ['jspdf', 'jspdf-autotable'],
          excel: ['exceljs'],
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
