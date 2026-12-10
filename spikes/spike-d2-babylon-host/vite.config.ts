import { defineConfig } from 'vite';
import path from 'node:path';

/**
 * 这个 spike 直接 import 仓库根的 `framework/hgf/render-babylon/`，
 * 而不是往 `src/framework/hgf/` 拷一份——目的是让"验过的代码"就是框架里的代码。
 *
 * 代价是框架文件在 vite root 之外：
 *   - `server.fs.allow` 要放开仓库根，否则 403
 *   - 裸导入 `@babylonjs/core` 会从框架目录向上找 node_modules 而找不到，
 *     所以这里显式 alias 到本 spike 装的这一份
 *
 * 正式模板不这么干：`hgf-sync` 会把框架拷进 `src/framework/hgf/`，
 * 裸导入按普通 Node 解析即可。
 */
export default defineConfig({
    base: './',
    resolve: {
        alias: {
            '@babylonjs/core': path.resolve(__dirname, 'node_modules/@babylonjs/core'),
        },
    },
    server: {
        host: '127.0.0.1',
        port: 5382,
        fs: { allow: [path.resolve(__dirname), path.resolve(__dirname, '../../framework')] },
    },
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
