#!/usr/bin/env node
/**
 * 框架同步：工厂 → 游戏项目。
 *
 * 三条规矩（对齐 gf-factory 的经验）：
 *   1. **一份真相**：库只在 `framework/hgf`
 *   2. **显式升级**：游戏项目里的拷贝由这个脚本覆盖，不手改
 *   3. **漂移可查**：`--check` 只比对不写，退出码非 0 表示有人偷改了库
 *
 * 用法：
 *   node tools/hgf-sync.mjs <项目目录>            # 覆盖并写 lock
 *   node tools/hgf-sync.mjs <项目目录> --check     # 只检查漂移
 *   node tools/hgf-sync.mjs --all                 # 所有模板 + --check
 */

import { createHash } from 'node:crypto';
import { cp, readFile, readdir, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SOURCE = path.join(ROOT, 'framework', 'hgf');
const VERSION_FILE = path.join(SOURCE, 'HGF_VERSION.txt');

/**
 * 不参与同步的东西：测试、tsconfig、编辑器缓存、框架自述文档。
 *
 * `.md` 也排除：框架目录里的 README 是给改框架的人看的，
 * 没必要在每个游戏项目里多一份拷贝。
 */
const EXCLUDE_PATTERNS = [
    /\.test\.ts$/,
    /^tsconfig\.json$/,
    /\.DS_Store$/,
    /^node_modules$/,
    /\.md$/,
];

/**
 * 框架里按渲染基座拆分的目录，模板按需保留。
 *
 * `ui-rex` 也算：它是 Phaser 形态专用的 RexUI 适配层占位目录，
 * 不该出现在 Three / 零引擎模板里。之前它不在这份名单里，
 * 于是 `new-game` 裁掉它、`hgf-sync` 又当"框架文件"补回来，
 * 两个工具对同一个目录的认知不一致（表现为新项目首次 `--check` 必红）。
 */
const RENDERER_DIRS = ['render-phaser', 'render-three', 'render-babylon', 'ui-rex'];

function parseArgs(argv) {
    const args = { target: null, check: false, all: false };
    for (const raw of argv) {
        if (raw === '--check') args.check = true;
        else if (raw === '--all') args.all = true;
        else if (!raw.startsWith('-')) args.target = raw;
    }
    return args;
}

async function readVersion() {
    return (await readFile(VERSION_FILE, 'utf8')).trim();
}

/** 递归列出相对路径 */
async function listFiles(dir, base = dir) {
    if (!existsSync(dir)) return [];
    const entries = await readdir(dir, { withFileTypes: true });
    const out = [];

    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        const rel = path.relative(base, full);
        if (EXCLUDE_PATTERNS.some((re) => re.test(rel) || re.test(entry.name))) continue;

        if (entry.isDirectory()) out.push(...(await listFiles(full, base)));
        else out.push(rel.split(path.sep).join('/'));
    }
    return out.sort();
}

/** 文件内容哈希，用于漂移检测 */
async function hashFile(file) {
    try {
        const content = await readFile(file);
        return createHash('sha256').update(content).digest('hex').slice(0, 16);
    } catch {
        return null;
    }
}

/** 计算整棵树的哈希（只统计框架文件） */
async function hashTree(dir) {
    const files = await listFiles(dir);
    const parts = [];
    for (const rel of files) {
        parts.push(`${rel}:${await hashFile(path.join(dir, rel))}`);
    }
    return createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 16);
}

/**
 * 模板拥有哪些可选基座。
 *
 * 优先读 lock（声明式），没有 lock 时按目录猜。
 * `ui-react` 也参与这套判断：纯 Phaser 模板不需要 React。
 *
 * 为什么要声明式：渲染基座是**模板级选择**，
 * 用目录猜的话，一旦同步脚本把别的基座拷进来，就再也判断不出原本要什么了。
 */
const OPTIONAL_DIRS = [...RENDERER_DIRS, 'ui-react'];

/**
 * 可选基座目录内部、只在特定基座下才存在的文件。
 *
 * `ui-react/three-host.tsx` 是 Three 的宿主组件——零引擎模板（text_idle）保留
 * `ui-react/` 但必须没有它。目录级裁剪看不到这一层，曾导致 text_idle 被永久判「有漂移」。
 * 键 = 文件相对路径，值 = 需要它的基座（lock 里的 renderers 标识）。
 */
const OPTIONAL_FILES = {
    'ui-react/three-host.tsx': 'render-three',
};

/**
 * 旧 lock 里可能存的是**引擎名**而不是目录名（`new-game.mjs` 曾经这么写，
 * 结果过滤后得到空数组，新项目第一次同步就被删掉 `render-three`）。
 * 这里做一层兼容映射，让老项目不会因为词汇不一致而丢目录。
 */
const LEGACY_RENDERER_ALIASES = {
    phaser: ['render-phaser'],
    three: ['render-three'],
    react: ['ui-react'],
    rex: ['ui-rex'],
};

function normalizeRendererIds(ids) {
    const out = [];
    for (const raw of ids) {
        if (OPTIONAL_DIRS.includes(raw)) {
            out.push(raw);
            continue;
        }
        for (const dir of LEGACY_RENDERER_ALIASES[raw] ?? []) {
            if (OPTIONAL_DIRS.includes(dir)) out.push(dir);
        }
    }
    return [...new Set(out)];
}

async function detectRenderers(projectDir) {
    const frameworkDir = path.join(projectDir, 'src', 'framework', 'hgf');
    const lockPath = path.join(projectDir, 'hgf_lock.json');

    if (existsSync(lockPath)) {
        try {
            const lock = JSON.parse(await readFile(lockPath, 'utf8'));
            if (Array.isArray(lock.renderers)) {
                const normalized = normalizeRendererIds(lock.renderers);
                // 空数组是合法声明（零引擎模板）；但"非空却全部无法识别"
                // 说明 lock 写的是引擎名或拼错了，落到目录探测更安全。
                if (lock.renderers.length === 0 || normalized.length > 0) return normalized;
            }
        } catch {
            /* 落到目录探测 */
        }
    }

    return OPTIONAL_DIRS.filter((dir) => existsSync(path.join(frameworkDir, dir)));
}

async function syncOnce(projectDir, { check }) {
    const target = path.join(projectDir, 'src', 'framework', 'hgf');
    const version = await readVersion();

    if (!existsSync(projectDir)) {
        return { target: projectDir, ok: false, reason: '目录不存在' };
    }

    // 模板没建过框架拷贝：直接整目录复制
    if (!existsSync(target)) {
        if (check) return { target: projectDir, ok: false, reason: '没有 src/framework/hgf，需要首次同步' };
        await mkdir(path.dirname(target), { recursive: true });
        await cp(SOURCE, target, { recursive: true, filter: (src) => !EXCLUDE_PATTERNS.some((re) => re.test(path.basename(src))) });
        await writeLock(projectDir, version, await hashTree(target), await detectRenderers(projectDir));
        return { target: projectDir, ok: true, action: 'initialized', version };
    }

    // 已存在：逐个文件比对
    // 只比对"这个模板该有的基座"——不用的渲染基座不算缺失
    const keepRenderers = await detectRenderers(projectDir);
    const shouldSkip = (rel) => {
        for (const dir of OPTIONAL_DIRS) {
            if (!keepRenderers.includes(dir) && rel.startsWith(`${dir}/`)) return true;
        }
        // 目录内部的可选文件：例如零引擎模板保留 ui-react/ 但没有 three-host.tsx
        for (const [file, renderer] of Object.entries(OPTIONAL_FILES)) {
            if (!keepRenderers.includes(renderer) && rel === file) return true;
        }
        return false;
    };

    const sourceFiles = (await listFiles(SOURCE)).filter((rel) => !shouldSkip(rel));
    const targetFiles = (await listFiles(target)).filter((rel) => {
        // 模板里残留的不该有的基座，记为 extra 但同步时会清掉
        return true;
    });

    const missing = [];
    const different = [];
    const extra = [];

    for (const rel of sourceFiles) {
        const s = await hashFile(path.join(SOURCE, rel));
        const t = await hashFile(path.join(target, rel));
        if (t === null) missing.push(rel);
        else if (s !== t) different.push(rel);
    }
    const sourceSet = new Set(sourceFiles);
    for (const rel of targetFiles) {
        if (shouldSkip(rel)) continue;      // 模板本来就不该有的基座，忽略
        if (!sourceSet.has(rel)) extra.push(rel);
    }

    if (check) {
        const drifted = missing.length + different.length + extra.length;
        return {
            target: projectDir,
            ok: drifted === 0,
            action: 'checked',
            version,
            missing,
            different,
            extra,
        };
    }

    // 覆盖：只覆盖框架自己的文件，**保留**模板选择的渲染基座目录
    for (const rel of [...missing, ...different]) {
        const from = path.join(SOURCE, rel);
        const to = path.join(target, rel);
        await mkdir(path.dirname(to), { recursive: true });
        await cp(from, to);
    }

    // 框架里删掉的文件，在拷贝里也删掉（否则会残留旧代码）
    for (const rel of extra) {
        // 保留模板主动挑掉的渲染基座目录（它们本来就不该在拷贝里）
        if (RENDERER_DIRS.some((dir) => rel.startsWith(`${dir}/`))) continue;
        await rm(path.join(target, rel), { force: true });
    }

    // 模板不该有的可选基座，同步后补删。
    // 用 OPTIONAL_DIRS 而不是 RENDERER_DIRS：ui-react 同样是可选的
    // （ui_flat 没有 React 依赖，就不该留 ui-react），
    // 只遍历 RENDERER_DIRS 会让它永久残留并让 tsc 报 "Cannot find module 'react'"。
    for (const dir of OPTIONAL_DIRS) {
        if (!keepRenderers.includes(dir)) {
            await rm(path.join(target, dir), { recursive: true, force: true });
        }
    }

    // 基座目录内部、只服务某个基座的文件也要删（与 new-game 的 ENGINE_ONLY_FILES 对齐）。
    // 漏掉这步时：ui_flat 被裁掉 render-three，ui-react/three-host.tsx 却被同步补回来，
    // 它 import 的 ../render-three/three-runtime 已不存在，tsc 直接报错。
    for (const [file, renderer] of Object.entries(OPTIONAL_FILES)) {
        if (!keepRenderers.includes(renderer)) {
            await rm(path.join(target, file), { force: true });
        }
    }

    const newHash = await hashTree(target);
    await writeLock(projectDir, version, newHash, keepRenderers);

    return {
        target: projectDir,
        ok: true,
        action: 'synced',
        version,
        updated: different.length,
        added: missing.length,
        removed: extra.length,
    };
}

async function writeLock(projectDir, version, frameworkHash, renderers) {
    const lockPath = path.join(projectDir, 'hgf_lock.json');
    const previous = existsSync(lockPath) ? JSON.parse(await readFile(lockPath, 'utf8')) : {};

    const lock = {
        ...previous,
        frameworkVersion: version,
        renderers,
        syncedAt: new Date().toISOString().slice(0, 10),
        frameworkHash,
        source: 'h5-game-factory/framework/hgf',
    };
    await writeFile(lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
}

/** 找出所有带 hgf_lock.json 的模板/项目 */
async function discoverProjects() {
    const templatesDir = path.join(ROOT, 'templates');
    if (!existsSync(templatesDir)) return [];
    const entries = await readdir(templatesDir, { withFileTypes: true });
    return entries
        .filter((e) => e.isDirectory() && existsSync(path.join(templatesDir, e.name, 'package.json')))
        .map((e) => path.join(templatesDir, e.name));
}

function printResult(result) {
    const name = path.basename(result.target);
    if (result.ok && result.action === 'checked' && result.missing.length + result.different.length + result.extra.length === 0) {
        console.log(`✅ ${name} · v${result.version} · 无漂移`);
        return;
    }
    if (result.ok && result.action === 'synced') {
        console.log(`✅ ${name} · 同步到 v${result.version}（改 ${result.updated} / 增 ${result.added} / 删 ${result.removed}）`);
        return;
    }
    if (result.ok && result.action === 'initialized') {
        console.log(`✅ ${name} · 首次同步到 v${result.version}`);
        return;
    }

    console.log(`❌ ${name} · ${result.reason ?? '有漂移'}`);
    if (result.different?.length) console.log(`   内容不同：${result.different.join(', ')}`);
    if (result.missing?.length) console.log(`   模板缺失：${result.missing.join(', ')}`);
    if (result.extra?.length) console.log(`   模板多出：${result.extra.join(', ')}`);
}

async function main() {
    const args = parseArgs(process.argv.slice(2));

    let projects;
    if (args.all) {
        projects = await discoverProjects();
    } else if (args.target) {
        projects = [path.resolve(args.target)];
    } else {
        console.error('用法：node tools/hgf-sync.mjs <项目目录> [--check] | --all [--check]');
        process.exit(2);
    }

    const results = [];
    for (const project of projects) {
        results.push(await syncOnce(project, { check: args.check }));
        printResult(results[results.length - 1]);
    }

    const failed = results.filter((r) => !r.ok).length;
    if (failed > 0) {
        console.log(`\n${failed} 个项目有问题`);
        process.exit(1);
    }
    console.log(`\n${results.length} 个项目全部正常`);
}

main().catch((error) => {
    console.error(error);
    process.exit(3);
});
