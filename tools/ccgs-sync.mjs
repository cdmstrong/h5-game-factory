#!/usr/bin/env node
/**
 * CCGS 同步：h5-game-factory/ccgs（git submodule）→ 游戏项目根目录。
 *
 * 设计原则：
 *   1. 源永远取 ccgs submodule 的 Git 对象（HEAD 或 --to <ref>），不取脏工作树。
 *   2. 只覆盖 CCGS 拥有的路径；游戏源码、AGENTS.md、HGF 框架目录不碰。
 *   3. CLAUDE.md / .gitignore 用 marker 更新，保留项目自己的内容。
 *   4. 每个项目用 docs/framework-lock.json 锁定版本；不升级就是不动。
 *
 * 用法：
 *   node tools/ccgs-sync.mjs <project>                     # 安装/更新到当前 HEAD
 *   node tools/ccgs-sync.mjs <project> --to ccgs-v1.3.0    # 指定 tag/commit
 *   node tools/ccgs-sync.mjs <project> --check             # 只检查漂移
 *   node tools/ccgs-sync.mjs <project> --dry-run           # 只列计划，不写
 *   node tools/ccgs-sync.mjs <project> --profile standard  # 新写 project.yaml 时的 rigor
 */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CCGS_DIR = path.join(ROOT, 'ccgs');
const LOCK_TEMPLATE = path.join(ROOT, 'templates', 'framework-lock.json');
const HGF_FRAMEWORK_DIR = path.join(ROOT, 'framework', 'hgf');
const HGF_VERSION_FILE = path.join(HGF_FRAMEWORK_DIR, 'HGF_VERSION.txt');

const CCGS_BEGIN = '<!-- CCGS:BEGIN -->';
const CCGS_END = '<!-- CCGS:END -->';
const HGF_BEGIN = '<!-- HGF:BEGIN -->';
const HGF_END = '<!-- HGF:END -->';
const GITIGNORE_BEGIN = '# >>> CCGS:BEGIN';
const GITIGNORE_END = '# <<< CCGS:END';
const TECHPREF_BEGIN = '<!-- CCGS:TECHPREF:BEGIN -->';
const TECHPREF_END = '<!-- CCGS:TECHPREF:END -->';
const PROJECTYAML_BEGIN = '# >>> CCGS:PROJECTYAML:BEGIN';
const PROJECTYAML_END = '# <<< CCGS:PROJECTYAML:END';

/**
 * 这些文件在 CCGS 源里存在，但不能按“整文件覆盖”同步：
 * - CLAUDE.md 由 marker 注入 CCGS 主体与 HGF 项目约定；
 * - project.yaml 是项目配置，缺失时生成最小 Web 配置，存在时不覆盖；
 * - technical-preferences.md 会被 /setup-engine 写入真实值，更新时只刷新 marker 提示。
 */
const MANAGED_FROM_CCGS = new Set([
    'CLAUDE.md',
    'project.yaml',
    '.claude/docs/technical-preferences.md',
]);

/** CCGS 完全拥有的路径：更新时可覆盖，不删除项目本地额外文件。 */
const OWNED_PATHS = [
    '.claude',
    'studio-tests',
    'docs/CLAUDE.md',
    'docs/COLLABORATIVE-DESIGN-PRINCIPLE.md',
    'docs/WORKFLOW-GUIDE.md',
    'docs/skill-flow-diagrams.md',
    'docs/migration-guide-v1.1.md',
    'docs/architecture',
    'docs/registry',
    'docs/engine-reference',
    'design/CLAUDE.md',
    'design/registry/entities.yaml',
    'production/.gdignore',
    'production/session-state/.gitkeep',
    'src/CLAUDE.md',
];

const VALID_PROFILES = new Set(['minimal', 'standard', 'full']);

function parseArgs(argv) {
    const args = {
        target: null,
        check: false,
        dryRun: false,
        to: null,
        profile: null,
    };

    for (let i = 0; i < argv.length; i += 1) {
        const raw = argv[i];
        if (raw === '--check') args.check = true;
        else if (raw === '--dry-run') args.dryRun = true;
        else if (raw === '--to') args.to = argv[++i];
        else if (raw === '--profile') args.profile = argv[++i];
        else if (raw === '--init' || raw === '--update') {
            // 两者行为一致：当前工具没有必要区分首次安装和升级。
        } else if (raw.startsWith('-')) {
            throw new Error(`未知参数：${raw}`);
        } else if (!args.target) {
            args.target = raw;
        }
    }

    if (!args.target) throw new Error('缺少目标项目目录。用法：node tools/ccgs-sync.mjs <project> [--to <ref>] [--check|--dry-run]');
    if (args.profile && !VALID_PROFILES.has(args.profile)) {
        throw new Error(`--profile 必须是 ${[...VALID_PROFILES].join(' / ')} 之一`);
    }
    return args;
}

async function runGit(args, cwd = CCGS_DIR) {
    const { stdout } = await execFileAsync('git', ['-C', cwd, ...args], {
        maxBuffer: 32 * 1024 * 1024,
        encoding: 'utf8',
    });
    return stdout.trimEnd();
}

async function runGitBuffer(args, cwd = CCGS_DIR) {
    const { stdout } = await execFileAsync('git', ['-C', cwd, ...args], {
        maxBuffer: 32 * 1024 * 1024,
        encoding: 'buffer',
    });
    return stdout;
}

function safeJoin(target, rel) {
    const root = path.resolve(target);
    const full = path.resolve(root, rel);
    if (full !== root && !full.startsWith(root + path.sep)) {
        throw new Error(`拒绝写入项目目录之外的路径：${rel}`);
    }
    return full;
}

function upsertBlock(content, begin, end, block) {
    const wrapped = `${begin}\n${block.trimEnd()}\n${end}`;
    const start = content.indexOf(begin);
    if (start >= 0) {
        const stop = content.indexOf(end, start);
        if (stop >= 0) {
            return content.slice(0, start) + wrapped + content.slice(stop + end.length);
        }
    }
    return `${content.trimEnd()}\n\n${wrapped}\n`;
}

function versionFromProjectYaml(text) {
    const match = text.match(/framework:\s*\n\s*version:\s*["']?([^\s"']+)["']?/);
    return match ? match[1] : 'unknown';
}

function profileFromProjectYaml(text) {
    const match = text.match(/modes:\s*\n\s*rigor:\s*["']?(minimal|standard|full)["']?/);
    return match ? match[1] : 'minimal';
}

function stripVersionPrefix(value) {
    return typeof value === 'string' ? value.replace(/^[^0-9]+/, '') : null;
}

async function readJsonIfExists(file, fallback = null) {
    if (!existsSync(file)) return fallback;
    try {
        return JSON.parse(await readFile(file, 'utf8'));
    } catch {
        return fallback;
    }
}

async function listRefFiles(ref) {
    const stdout = await runGit(['ls-tree', '-r', '-z', '--name-only', ref, '--', ...OWNED_PATHS]);
    return stdout.split('\0').filter(Boolean).sort();
}

async function readRefText(ref, rel) {
    return (await runGitBuffer(['show', `${ref}:${rel}`])).toString('utf8');
}

async function readRefBuffer(ref, rel) {
    return runGitBuffer(['show', `${ref}:${rel}`]);
}

async function currentHgfInfo() {
    const version = existsSync(HGF_VERSION_FILE)
        ? (await readFile(HGF_VERSION_FILE, 'utf8')).trim()
        : 'unknown';
    let commit = null;
    try {
        commit = await runGit(['rev-parse', 'HEAD'], ROOT);
    } catch {
        commit = null;
    }
    return { version, commit };
}

async function deriveCommands(target) {
    const pkg = await readJsonIfExists(path.join(target, 'package.json'), {});
    const scripts = pkg?.scripts ?? {};
    const commands = {};
    if (scripts.build) commands.build = 'npm run build';
    if (scripts.dev) commands.run = 'npm run dev';
    else if (scripts.start) commands.run = 'npm run start';
    if (scripts.test) commands.test = 'npm run test';
    if (commands.build) commands.smoke = commands.build;
    return commands;
}

function yamlValue(value) {
    return JSON.stringify(String(value));
}

async function buildProjectYaml(target, ccgsVersion, profile) {
    const commands = await deriveCommands(target);
    const pkg = await readJsonIfExists(path.join(target, 'package.json'), {});
    const viteVersion = stripVersionPrefix(pkg?.devDependencies?.vite ?? pkg?.dependencies?.vite);
    const lines = [
        GITIGNORE_BEGIN,
        '# CCGS starter config — generated by tools/ccgs-sync.mjs',
        'schema_version: 1',
        '',
        'framework:',
        `  version: ${yamlValue(ccgsVersion)}`,
        `  last_upgraded: ${yamlValue(new Date().toISOString().slice(0, 10))}`,
        '',
        'engine:',
        '  name: "Web"',
    ];
    if (viteVersion) lines.push(`  version: ${yamlValue(viteVersion)}`);
    lines.push('  language: "TypeScript"', '');
    lines.push('modes:', `  rigor: ${yamlValue(profile)}`, '  automation: "collaborative"', '');
    lines.push('commands:');
    for (const [key, value] of Object.entries(commands)) {
        lines.push(`  ${key}: ${yamlValue(value)}`);
    }
    lines.push(GITIGNORE_END, '');
    return lines.join('\n');
}

function buildGitignoreBlock() {
    return [
        '.claude/settings.local.json',
        '.claude/agent-memory/',
        '.claude/worktrees/',
        'CLAUDE.local.md',
        'project.local.yaml',
        'production/session-logs/',
        'production/session-state/',
        '.scratch/',
        '/reports/',
        '/test-results/',
    ].join('\n');
}

function buildHgfBlock() {
    return [
        '## HGF 项目约定',
        '',
        '- 玩法规则写在 `src/game/domain/`；UI 只 dispatch 命令，不改状态。',
        '- `src/framework/hgf/` 属于框架层，升级走 `hgf-sync`，不要手改。',
        '- 框架版本记录在 `docs/framework-lock.json`；升级与回滚都要改这个文件。',
        '',
        '## 沟通语言',
        '',
        '本项目所有面向用户的输出使用简体中文；命令、路径、代码标识符、状态 token 保持原文。',
    ].join('\n');
}

async function readExisting(file) {
    try {
        return await readFile(file);
    } catch (error) {
        if (error?.code === 'ENOENT') return null;
        throw error;
    }
}

function pushPlan(plan, { type, abs, rel, data, action }) {
    plan.push({ type, abs, rel, data, action });
}

async function listTargetFiles(target, relDir) {
    const abs = safeJoin(target, relDir);
    if (!existsSync(abs)) return [];
    const out = [];
    async function walk(dir, base) {
        const entries = await readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
            if (['.git', 'node_modules', 'dist'].includes(entry.name)) continue;
            const full = path.join(dir, entry.name);
            const rel = path.relative(base, full).split(path.sep).join('/');
            if (entry.isDirectory()) await walk(full, base);
            else out.push(rel);
        }
    }
    await walk(abs, abs);
    return out.map((rel) => `${relDir}/${rel}`);
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const target = path.resolve(args.target);
    if (!existsSync(target)) throw new Error(`目标项目目录不存在：${target}`);
    if (!existsSync(path.join(CCGS_DIR, '.git'))) {
        throw new Error(`ccgs 不是 Git 仓库：${CCGS_DIR}。请先初始化 submodule。`);
    }

    const requestedRef = args.to ?? 'HEAD';
    const ref = await runGit(['rev-parse', '--verify', `${requestedRef}^{commit}`]);
    const ccgsProjectYaml = await readRefText(ref, 'project.yaml');
    const ccgsVersion = versionFromProjectYaml(ccgsProjectYaml);
    const ccgsClaude = await readRefText(ref, 'CLAUDE.md');
    const hgf = await currentHgfInfo();

    let profile = args.profile ?? profileFromProjectYaml(ccgsProjectYaml);
    const targetProjectYamlPath = path.join(target, 'project.yaml');
    if (existsSync(targetProjectYamlPath)) {
        profile = args.profile ?? profileFromProjectYaml(await readFile(targetProjectYamlPath, 'utf8'));
    }

    const lockTemplate = await readJsonIfExists(LOCK_TEMPLATE, {});
    const lock = {
        ...lockTemplate,
        schema: 1,
        generatedBy: 'tools/ccgs-sync.mjs',
        updatedAt: new Date().toISOString().slice(0, 10),
        hgf: {
            version: hgf.version,
            commit: hgf.commit,
            source: 'github.com/cdmstrong/h5-game-factory',
        },
        ccgs: {
            version: ccgsVersion,
            commit: ref,
            source: 'github.com/cdmstrong/Claude-Code-Game-Studios',
            requestedRef,
        },
        project: {
            ...(lockTemplate.project ?? {}),
            profile,
            language: 'zh-CN',
        },
    };

    const plan = [];
    const sourceFiles = await listRefFiles(ref);
    const sourceSet = new Set(sourceFiles);

    for (const rel of sourceFiles) {
        if (MANAGED_FROM_CCGS.has(rel)) continue;
        const abs = safeJoin(target, rel);
        const data = await readRefBuffer(ref, rel);
        const existing = await readExisting(abs);
        if (!existing) pushPlan(plan, { type: 'file', abs, rel, data, action: 'create' });
        else if (!Buffer.compare(existing, data)) continue;
        else pushPlan(plan, { type: 'file', abs, rel, data, action: 'update' });
    }

    const claudePath = path.join(target, 'CLAUDE.md');
    const existingClaude = (await readExisting(claudePath))?.toString('utf8') ?? '';
    const ccgsBlock = `${CCGS_BEGIN}\n${ccgsClaude.trimEnd()}\n${CCGS_END}`;
    const hgfBlock = `${HGF_BEGIN}\n${buildHgfBlock().trimEnd()}\n${HGF_END}`;
    let nextClaude;
    if (!existingClaude) {
        nextClaude = `# ${path.basename(target)} · 项目指令\n\n${hgfBlock}\n\n${ccgsBlock}\n`;
    } else {
        nextClaude = upsertBlock(existingClaude, HGF_BEGIN, HGF_END, buildHgfBlock());
        nextClaude = upsertBlock(nextClaude, CCGS_BEGIN, CCGS_END, ccgsClaude);
    }
    if (nextClaude !== existingClaude) {
        pushPlan(plan, {
            type: 'managed',
            abs: claudePath,
            rel: 'CLAUDE.md',
            data: nextClaude,
            action: existingClaude ? 'update-markers' : 'create',
        });
    }

    const techprefPath = path.join(target, '.claude', 'docs', 'technical-preferences.md');
    const existingTechpref = (await readExisting(techprefPath))?.toString('utf8') ?? '';
    const techprefNotice = [
        '> 本文件由 `/setup-engine` 写入真实项目偏好。',
        '> 不要把框架默认值手改回来；CCGS 升级不会覆盖这里的项目配置。',
        `> 当前 CCGS 源版本：${ccgsVersion} @ ${ref.slice(0, 8)}`,
    ].join('\n');
    const nextTechpref = upsertBlock(existingTechpref, TECHPREF_BEGIN, TECHPREF_END, techprefNotice);
    if (existingTechpref && nextTechpref !== existingTechpref) {
        pushPlan(plan, {
            type: 'managed',
            abs: techprefPath,
            rel: '.claude/docs/technical-preferences.md',
            data: nextTechpref,
            action: 'update-markers',
        });
    }

    const ignorePath = path.join(target, '.gitignore');
    const existingIgnore = (await readExisting(ignorePath))?.toString('utf8') ?? '';
    const nextIgnore = upsertBlock(existingIgnore, GITIGNORE_BEGIN, GITIGNORE_END, buildGitignoreBlock());
    if (nextIgnore !== existingIgnore) {
        pushPlan(plan, {
            type: 'managed',
            abs: ignorePath,
            rel: '.gitignore',
            data: nextIgnore,
            action: existingIgnore ? 'update-markers' : 'create',
        });
    }

    if (!existsSync(targetProjectYamlPath)) {
        const data = await buildProjectYaml(target, ccgsVersion, profile);
        pushPlan(plan, {
            type: 'managed',
            abs: targetProjectYamlPath,
            rel: 'project.yaml',
            data,
            action: 'create-web-config',
        });
    }

    const lockPath = path.join(target, 'docs', 'framework-lock.json');
    const lockData = `${JSON.stringify(lock, null, 2)}\n`;
    const existingLock = (await readExisting(lockPath))?.toString('utf8') ?? '';
    if (existingLock !== lockData) {
        pushPlan(plan, {
            type: 'lock',
            abs: lockPath,
            rel: 'docs/framework-lock.json',
            data: lockData,
            action: existingLock ? 'update' : 'create',
        });
    }

    const extra = [];
    for (const owned of OWNED_PATHS) {
        if (owned.includes('.')) continue;
        const targetFiles = await listTargetFiles(target, owned);
        for (const rel of targetFiles) {
            if (!sourceSet.has(rel)) extra.push(rel);
        }
    }

    if (args.check || args.dryRun) {
        console.log(`CCGS 源：${ref}（${ccgsVersion}）`);
        console.log(`目标项目：${target}`);
        console.log(`计划变更：${plan.length} 项`);
        for (const item of plan) {
            console.log(`- ${item.action}  ${item.rel}`);
        }
        if (extra.length) console.log(`保留本地额外文件：${extra.length} 项（不会删除）`);
        if (args.check && plan.length) process.exitCode = 1;
        return;
    }

    for (const item of plan) {
        await mkdir(path.dirname(item.abs), { recursive: true });
        await writeFile(item.abs, item.data);
    }

    console.log(`CCGS 同步完成：${target}`);
    console.log(`- ccgs: ${ccgsVersion} @ ${ref.slice(0, 8)}`);
    console.log(`- hgf:  ${hgf.version}${hgf.commit ? ` @ ${hgf.commit.slice(0, 8)}` : ''}`);
    console.log(`- 写入：${plan.length} 项`);
    if (extra.length) console.log(`- 保留本地额外文件：${extra.length} 项`);
    console.log(`- lock：docs/framework-lock.json`);
}

main().catch((error) => {
    console.error(`ccgs-sync 失败：${error.message}`);
    process.exitCode = 1;
});
