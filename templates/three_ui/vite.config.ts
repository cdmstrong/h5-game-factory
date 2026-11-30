import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
    base: './',
    plugins: [react(), tailwindcss()],
    server: { host: '127.0.0.1', port: 5194 },
    build: {
        target: 'es2022',
        assetsInlineLimit: 0,
        rollupOptions: {
            output: {
                manualChunks: {
                    react: ['react', 'react-dom'],
                    three: ['three'],
                },
            },
        },
    },
});
