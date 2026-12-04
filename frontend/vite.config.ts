import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import Components from 'unplugin-vue-components/vite'
import { PrimeVueResolver } from '@primevue/auto-import-resolver'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    Components({
      dirs: [fileURLToPath(new URL('./src/shared/ui', import.meta.url))],
      resolvers: [PrimeVueResolver()],
    }),
  ],
  define: {
    // App version: set by CI from the release tag (VITE_APP_VERSION), and
    // falls back to 'dev' for local builds. (package.json version is unused.)
    __APP_VERSION__: JSON.stringify(process.env.VITE_APP_VERSION || 'dev'),
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    // Increase chunk size warning limit since Monaco Editor is large
    chunkSizeWarningLimit: 1000,
    // Reduce parallelism for Docker builds to avoid memory issues
    sourcemap: false,
    rollupOptions: {
      maxParallelFileOps: 2,
      output: {
        // Match package boundaries: a broad "vue" match also captures every
        // application .vue file, PrimeVue, and Heroicons' Vue adapter.
        manualChunks(id) {
          const marker = '/node_modules/'
          const path = id.replaceAll('\\', '/')
          if (!path.includes(marker)) return
          const dependency = path.slice(path.lastIndexOf(marker) + marker.length)
          const isPackage = (name: string) => dependency.startsWith(`${name}/`)

          if (isPackage('monaco-editor')) return 'monaco-editor'
          if (isPackage('vue') || dependency.startsWith('@vue/')) return 'vue-vendor'
          if (isPackage('vue-router')) return 'vue-router'
          if (isPackage('pinia')) return 'pinia'
          if (isPackage('primevue') || dependency.startsWith('@primevue/')) return 'primevue-vendor'
          if (dependency.startsWith('@heroicons/')) return 'heroicons'
          if (isPackage('axios')) return 'axios'
          return 'vendor'
        },
        // Asset file naming
        assetFileNames: (assetInfo) => {
          if (assetInfo.name?.endsWith('.css')) {
            return 'assets/css/[name]-[hash][extname]'
          }
          if (assetInfo.name?.match(/\.(woff2?|eot|ttf|otf)$/)) {
            return 'assets/fonts/[name]-[hash][extname]'
          }
          if (assetInfo.name?.match(/\.(png|jpe?g|gif|svg|ico)$/)) {
            return 'assets/images/[name]-[hash][extname]'
          }
          return 'assets/[name]-[hash][extname]'
        },
        // Chunk file naming
        chunkFileNames: 'assets/js/[name]-[hash].js',
        // Entry file naming
        entryFileNames: 'assets/js/[name]-[hash].js',
      },
    },
    // Minification options - use default esbuild for better performance
    minify: 'esbuild',
  },
  server: {
    // Default 5173 is taken by another project; pin this one to 5179.
    // strictPort avoids silently falling back to a different port.
    port: 5179,
    strictPort: true,
    proxy: {
      '/api': {
        // Defaults to the local backend (`./dev.sh`). Point it at a real
        // device to develop the frontend against live sing-box data:
        //   VITE_API_PROXY=http://192.168.31.1:8080 bun run dev
        target: process.env.VITE_API_PROXY || 'http://localhost:5100',
        changeOrigin: true,
        // The log tail and the DNS probe are SSE. Nothing extra is needed here
        // — http-proxy streams a chunked response through untouched, and this
        // was verified end to end against the dev server. The buffering that
        // does bite SSE lives in production reverse proxies, and the server
        // answers it there with `X-Accel-Buffering: no` (see sse.go).
      },
    },
  },
  css: {
    postcss: {
      plugins: [],
    },
  },
})
