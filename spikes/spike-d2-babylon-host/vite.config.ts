import { defineConfig } from 'vite';

export default defineConfig({
    base: './',
    server: { host: '127.0.0.1', port: 5382 },
    build: {
        target: 'es2022',
        assetsInlineLimit: 0,
        rollupOptions: {
            output: {
                manualChunks: { babylon: ['@babylonjs/core'] },
            },
        },
    },
});
