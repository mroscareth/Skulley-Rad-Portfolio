// Build sin minificar para perfilar con el JS Self-Profiling API (rendimiento.md, 2026-12-03): los nombres de las
// funciones salen tal cual, `vite preview` manda `Document-Policy: js-profiling` (sin él `new Profiler()` no
// existe) y pasa /api y /uploads a producción para que la tienda tenga sus datos.
//   npx vite build --config scripts/perf/vite.perf.config.mjs
//   npx vite preview --config scripts/perf/vite.perf.config.mjs     → http://localhost:4180
// En el navegador: abrir /robots.txt, inyectar el contador con document.write (rendimiento.md, "Cómo medir") y
// `new Profiler({ sampleInterval: 1, maxBufferSize: 2000000 })` antes del bundle.
import { defineConfig, mergeConfig } from 'vite'
import base from '../../vite.config.js'

export default defineConfig(async (env) => {
  const b = typeof base === 'function' ? await base(env) : base
  return mergeConfig(b, {
    build: { outDir: '.perf/dist', emptyOutDir: true, minify: false, sourcemap: false, reportCompressedSize: false },
    preview: {
      port: 4180, strictPort: true,
      headers: { 'Document-Policy': 'js-profiling' },
      proxy: {
        '/api': { target: 'https://skulleyrad.com', changeOrigin: true },
        '/uploads': { target: 'https://skulleyrad.com', changeOrigin: true },
      },
    },
  })
})
