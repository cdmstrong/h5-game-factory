#!/usr/bin/env node
/**
 * 发布框架：同步 + 全量回归。
 *
 * 一条命令做完三件事：
 *   1. 把 `framework/hgf` 刷进所有模板（或指定项目）
 *   2. 逐个跑域层单测
 *   3. 逐个跑浏览器验收（需要 dev server 已启动，或用 --no-e2e 跳过）
 *
 * 用法：
 *   node tools/hgf-release.mjs                   # 全部模板
 *   node tools/hgf-release.mjs templates/ui_flat  # 只刷一个
 *   node tools/hgf-release.mjs --no-e2e           # 只同步 + 单测
 *
 * 设计取舍：**跑不过就是不能提交**。
 * 所以这里不做"尽力而为"，任一失败都在末尾汇总并以非 0 退出。
 */

import { spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TEMPLATES_DIR = path.join(ROOT, 'templates');

function parseArgs(argv) {
    const args = { targets: [], noE2e: false, check: false };
    for (const raw of argv) {
        if (raw === '--no-e2e') args.noE2e = true;
        else if (raw === '--check') args.check = true;
        else if (!raw.startsWith('-')) args.targets.push(path.resolve(raw));
    }
    return args;
}

/** 跑一条命令，返回 { code, output } */
function run(command, commandArgs, cwd, extraEnv = {}) {
    return new Promise((resolve) => {
        const child = spawn(command, commandArgs, {
            cwd,
            shell: process.platform === 'win32',
            env: { ...process.env, ...extraEnv },
        });
        let output = '';
        child.stdout.on('data', (chunk) => {
            output += chunk.toString();
        });
        child.stderr.on('data', (chunk) => {
            output += chunk.toString();
        });
        child.on('close', (code) => resolve({ code: code ?? 1, output }));
        child.on('error', (error) => resolve({ code: 1, output: String(error) }));
    });
}

async function discoverTemplates() {
    const entries = await readdir(TEMPLATES_DIR, { withFileTypes: true });
    const out = [];
    for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const dir = path.join(TEMPLATES_DIR, entry.name);
        if (existsSync(path.join(dir, 'package.json'))) out.push(dir);
    }
    return out;
}

/** 每个模板可能要跑的验收脚本 */
async function verifyScripts(projectDir) {
    const scriptsDir = path.join(projectDir, 'scripts');
    if (!existsSync(scriptsDir)) return [];
    const entries = await readdir(scriptsDir);
    return entries.filter((name) => name.startsWith('verify') && name.endsWith('.cjs')).sort();
}

/** 从 vite.config.ts 里读端口（简单正则，配置是我们自己写的，格式稳定） */
async function devPort(projectDir) {
    const configPath = path.join(projectDir, 'vite.config.ts');
    if (!existsSync(configPath)) return null;
    const content = await readFile(configPath, 'utf8');
    const match = content.match(/port:\s*(\d+)/);
    return match ? Number(match[1]) : null;
}

async function serverUp(port, timeoutMs = 1500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(`http://127.0.0.1:${port}/`, { signal: controller.signal });
        return response.ok;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const templates = args.targets.length > 0 ? args.targets : await discoverTemplates();

    const results = [];
    const record = (name, ok, detail) => {
        results.push({ name, ok, detail });
        console.log(`${ok ? '✅' : '❌'} ${name} · ${detail}`);
    };

    // —— 1. 同步
    console.log('\n=== 同步框架 ===');
    const syncArgs = args.check ? ['tools/hgf-sync.mjs', '--all', '--check'] : ['tools/hgf-sync.mjs', '--all'];
    if (args.targets.length > 0) {
        // 指定目标时逐个刷
        for (const target of templates) {
            const sync = await run(
                process.execPath,
                ['tools/hgf-sync.mjs', target, ...(args.check ? ['--check'] : [])],
                ROOT,
            );
            record(`sync ${path.basename(target)}`, sync.code === 0, sync.output.trim().split('\n').pop() ?? '');
        }
    } else {
        const sync = await run(process.execPath, syncArgs, ROOT);
        record('sync 全部模板', sync.code === 0, sync.code === 0 ? '无漂移' : '有漂移，先修');
        if (sync.code !== 0) {
            console.log(sync.output);
        }
    }

    // —— 2. 域层单测（一次跑全部，快）
    console.log('\n=== 域层单测 ===');
    const unit = await run('npx', ['vitest', 'run'], ROOT);
    const unitSummary = unit.output.trim().split('\n').filter((line) => line.includes('Tests')).pop() ?? '';
    record('vitest run', unit.code === 0, unitSummary || (unit.code === 0 ? '通过' : '失败'));
    if (unit.code !== 0) {
        console.log(unit.output.split('\n').slice(-30).join('\n'));
    }

    // —— 2.5 i18n 调用 lint（阻断）
    console.log('\n=== i18n 调用检查 ===');
    const i18nLint = await run(process.execPath, ['tools/i18n-lint.mjs', '--all'], ROOT);
    const i18nDetail = i18nLint.output.trim().split('\n').filter(Boolean).pop() ?? (i18nLint.code === 0 ? '通过' : '失败');
    record('i18n-lint', i18nLint.code === 0, i18nDetail);
    if (i18nLint.code !== 0) {
        console.log(i18nLint.output.split('\n').slice(-40).join('\n'));
    }

    // —— 3. 每个模板的浏览器验收
    if (!args.noE2e) {
        console.log('\n=== 浏览器验收 ===');
        for (const template of templates) {
            const name = path.basename(template);
            const port = await devPort(template);
            const scripts = await verifyScripts(template);

            if (!port || scripts.length === 0) {
                record(`${name} 验收`, false, '没找到 vite 端口或 verify 脚本');
                continue;
            }

            const up = await serverUp(port);
            if (!up) {
                record(`${name} 验收`, false, `dev server 未启动（端口 ${port}）。先运行 npx vite --port ${port}`);
                continue;
            }

            for (const script of scripts) {
                // 两个模板的 verify 脚本都认自己的 URL 环境变量，全传不冲突
                const result = await run(process.execPath, [path.join('scripts', script)], template, {
                    UI_FLAT_URL: `http://127.0.0.1:${port}/`,
                    THREE_UI_URL: `http://127.0.0.1:${port}/`,
                });
                const passed = result.code === 0;
                const lastLine = result.output.trim().split('\n').pop() ?? '';
                record(`${name} · ${script}`, passed, lastLine);
                if (!passed) console.log(result.output.split('\n').slice(-20).join('\n'));
            }
        }
    }

    // —— 汇总
    const failed = results.filter((r) => !r.ok);
    console.log('\n=== 汇总 ===');
    for (const r of results) console.log(`${r.ok ? '✅' : '❌'} ${r.name} · ${r.detail}`);

    if (failed.length > 0) {
        console.log(`\n❌ ${failed.length} 项失败，不能提交`);
        process.exit(1);
    }
    console.log(`\n✅ ${results.length} 项全部通过`);
}

main().catch((error) => {
    console.error(error);
    process.exit(3);
});
