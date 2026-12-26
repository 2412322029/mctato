// @ts-nocheck
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'path';
// https://vitejs.dev/config/
export default defineConfig({
    plugins: [vue()],
    base: './',
    publicDir: 'public',
    server: {
        // 开发环境把联机请求代理到 Python 后端（cd ../server && uv run python main.py）
        proxy: {
            '/ws': { target: 'ws://127.0.0.1:8765', ws: true, changeOrigin: true },
            '/api': { target: 'http://127.0.0.1:8765', changeOrigin: true },
        },
    },
    build: {
        rollupOptions: {
            input: {
                index: path.resolve(__dirname, 'index.html'),
                // about: path.resolve(__dirname, 'editer.html'),
            },
            output: {
                // chunkFileNames: 'static/[name]-[hash].js',
                // entryFileNames: "static/[name]-[hash].js",
                // assetFileNames: "static/asset/[name]-[hash].[ext]"
            }
        },
    }

})
