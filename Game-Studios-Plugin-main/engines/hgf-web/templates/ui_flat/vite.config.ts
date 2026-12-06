import { defineConfig } from 'vite';

export default defineConfig({
    base: './',
    server: { host: '127.0.0.1', port: 5193 },
    build: {
        target: 'es2022',
        assetsInlineLimit: 0,
        rollupOptions: {
            output: { manualChunks: { phaser: ['phaser'], rex: ['phaser4-rex-plugins/dist/rexuiplugin.esm.js'] } },
        },
    },
});
