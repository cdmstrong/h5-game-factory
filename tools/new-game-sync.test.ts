import { describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NEW_GAME = path.join(ROOT, 'tools', 'new-game.mjs');
const HGF_SYNC = path.join(ROOT, 'tools', 'hgf-sync.mjs');

/**
 * P0 回归：`new-game` 写出的 `hgf_lock.json` 必须能被 `hgf-sync` 正确理解。
 *
 * 历史 bug：`new-game` 写 `renderers: ['three', 'react']`（引擎名），而
 * `hgf-sync` 的 `detectRenderers()` 只认框架目录名，过滤后得到 `[]`，
 * 于是新项目第一次同步就删掉了 `render-three`，而 `ui-react/three-host.tsx`
 * 还 import 着 `../render-three/three-runtime`，项目直接编译不过。
 */
describe('new-game → hgf-sync 契约', () => {
    async function scaffold(template) {
        const base = await mkdtemp(path.join(os.tmpdir(), `hgf-lock-${template}-`));
        const out = path.join(base, 'game');
        await execFileAsync(process.execPath, [
            NEW_GAME,
            '--template', template,
            '--out', out,
            '--name', '契约测试',
            '--no-git',
        ]);
        return out;
    }

    it('lock 的 renderers 存框架目录名，不存引擎名', async () => {
        const out = await scaffold('three_ui');
        const lock = JSON.parse(await readFile(path.join(out, 'hgf_lock.json'), 'utf8'));

        expect(lock.renderers).toEqual(['render-three', 'ui-react']);
        // 引擎名不该出现在 lock 里：hgf-sync 认不出它们
        expect(lock.renderers).not.toContain('three');
        expect(lock.renderers).not.toContain('react');
    });

    it('新项目首次 hgf-sync --check 无漂移', async () => {
        const out = await scaffold('three_ui');

        // 首次 check 应该直接通过；失败时 execFile 会抛错，这里用 try 拿输出便于排查
        let stdout = '';
        try {
            ({ stdout } = await execFileAsync(process.execPath, [HGF_SYNC, out, '--check']));
        } catch (error) {
            throw new Error(`首次 sync --check 失败：\n${error.stdout ?? ''}${error.stderr ?? ''}`);
        }
        expect(stdout).toContain('无漂移');
    });

    it('首次同步后渲染基座目录还在（不被误删）', async () => {
        const out = await scaffold('three_ui');
        const frameworkDir = path.join(out, 'src', 'framework', 'hgf');

        await execFileAsync(process.execPath, [HGF_SYNC, out]);

        expect(existsSync(path.join(frameworkDir, 'render-three', 'three-runtime.ts'))).toBe(true);
        expect(existsSync(path.join(frameworkDir, 'ui-react', 'three-host.tsx'))).toBe(true);

        // lock 同步后仍然是目录名
        const lock = JSON.parse(await readFile(path.join(out, 'hgf_lock.json'), 'utf8'));
        expect(lock.renderers).toEqual(['render-three', 'ui-react']);
    });

    it('零引擎模板只保留 ui-react，且不残留 three-host', async () => {
        const out = await scaffold('text_idle');
        const frameworkDir = path.join(out, 'src', 'framework', 'hgf');

        await execFileAsync(process.execPath, [HGF_SYNC, out]);

        const lock = JSON.parse(await readFile(path.join(out, 'hgf_lock.json'), 'utf8'));
        // text_idle 保留 ui-react（React 面板），只是不要 three-host
        expect(lock.renderers).toEqual(['ui-react']);
        expect(existsSync(path.join(frameworkDir, 'ui-react', 'runtime-store.ts'))).toBe(true);
        expect(existsSync(path.join(frameworkDir, 'ui-react', 'three-host.tsx'))).toBe(false);
    });

    it('旧 lock 写引擎名时按目录名兼容，不误删目录', async () => {
        const out = await scaffold('three_ui');
        const frameworkDir = path.join(out, 'src', 'framework', 'hgf');

        // 模拟旧版 new-game 写出的 lock
        const { writeFile } = await import('node:fs/promises');
        const lockPath = path.join(out, 'hgf_lock.json');
        const lock = JSON.parse(await readFile(lockPath, 'utf8'));
        await writeFile(lockPath, `${JSON.stringify({ ...lock, renderers: ['three', 'react'] }, null, 2)}\n`, 'utf8');

        await execFileAsync(process.execPath, [HGF_SYNC, out]);

        expect(existsSync(path.join(frameworkDir, 'render-three', 'three-runtime.ts'))).toBe(true);
        const fixed = JSON.parse(await readFile(lockPath, 'utf8'));
        expect(fixed.renderers).toEqual(['render-three', 'ui-react']);
    });
});
