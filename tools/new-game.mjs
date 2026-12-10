#!/usr/bin/env node
/**
 * 新建游戏项目：复制模板 → 拷框架 → 换名 → 写 lock → 生成 AGENTS.md。
 *
 * 用法：
 *   node tools/new-game.mjs --template ui_flat --out ../my-shop --name "灵茶小铺"
 *   node tools/new-game.mjs --template three_ui --out ../my-3d --name "三维杂货铺"
 *
 * 设计取舍（照搬 gf-factory 的结论）：
 *   - **不做 submodule，不搞版本矩阵**：拷贝 + lock 文件就够
 *   - **库永远从工厂根拿**，不信任模板里的拷贝
 *   - 新项目一落地就有自己的 AGENTS.md，AI 派活时先读它
 */

import { cp, mkdir, readFile, readdir, writeFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TEMPLATES = path.join(ROOT, 'templates');
const FRAMEWORK = path.join(ROOT, 'framework', 'hgf');
const VERSION_FILE = path.join(FRAMEWORK, 'HGF_VERSION.txt');
const CCGS_DIR = path.join(ROOT, 'ccgs');
const CCGS_SYNC = path.join(ROOT, 'tools', 'ccgs-sync.mjs');

/** 每个模板的元信息：决定生成哪些文件、AGENTS.md 写什么 */
const TEMPLATE_META = {
    ui_flat: {
        label: '扁平皮 · Phaser 4 + RexUI（形态 1）',
        /** 该模板需要的框架子目录；不在列表里的会被裁掉 */
        keepFrameworkDirs: ['render-phaser', 'ui-rex'],
        stateFile: 'src/game/domain/tycoon-state.ts',
        pageDir: 'src/game/pages',
        uiDir: null,
        sceneFile: null,
        themeFile: 'src/theme/tokens.ts',
        doc: '06-模板实测与踩坑',
        domainDesc: '全部数值',
        verify: ['node scripts/verify.cjs', 'node scripts/verify-save.cjs'],
        devPort: 5193,
    },
    text_idle: {
        label: '纯文字皮 · React DOM（形态 5，零引擎）',
        keepFrameworkDirs: ['ui-react'],
        stateFile: 'src/game/domain/mayor-state.ts',
        pageDir: null,
        uiDir: 'src/ui',
        sceneFile: null,
        themeFile: 'src/index.css（@theme 块）',
        doc: '07-three_ui模板',
        domainDesc: '全部数值：政策、事件、节奏',
        verify: ['node scripts/verify.cjs'],
        devPort: 5196,
    },
    three_ui: {
        label: '3D 展示皮 · Three + React DOM（形态 3）',
        keepFrameworkDirs: ['render-three', 'ui-react'],
        stateFile: 'src/game/domain/shop-state.ts',
        pageDir: null,
        uiDir: 'src/ui',
        sceneFile: 'src/game/scene/shop-scene.ts',
        themeFile: 'src/index.css（@theme 块）',
        doc: '07-three_ui模板',
        domainDesc: '全部数值：商品、升级曲线、节奏',
        verify: ['node scripts/verify.cjs'],
        devPort: 5194,
    },
    three_wave: {
        label: '波次射击皮 · Three + React DOM（形态 3/4，含 BOSS/冰冻/击退）',
        keepFrameworkDirs: ['render-three', 'ui-react'],
        stateFile: 'src/game/domain/highway-state.ts',
        pageDir: null,
        uiDir: 'src/ui',
        sceneFile: 'src/game/scene/highway-scene.ts',
        themeFile: 'src/index.css（@theme 块）',
        doc: '10-波次射击模板',
        domainDesc: '全部数值：武器/升级/怪物/BOSS/波次表/关卡种子',
        verify: ['node scripts/verify.cjs'],
        devPort: 5199,
    },
};

/** 复制时要排除的东西 */
const SKIP = new Set(['node_modules', 'dist', 'shots', '.git', '.DS_Store', 'package-lock.json', 'hgf_lock.json']);

function parseArgs(argv) {
    const args = { template: 'ui_flat', out: null, name: null, git: true, ccgs: false, profile: null };
    for (let i = 0; i < argv.length; i += 1) {
        const key = argv[i];
        const next = argv[i + 1];
        if (key === '--template') {
            args.template = next;
            i += 1;
        } else if (key === '--out') {
            args.out = next;
            i += 1;
        } else if (key === '--name') {
            args.name = next;
            i += 1;
        } else if (key === '--no-git') {
            args.git = false;
        } else if (key === '--ccgs') {
            args.ccgs = true;
        } else if (key === '--profile') {
            args.profile = next;
            i += 1;
        }
    }
    return args;
}

async function copyTree(from, to, { skipFramework = false } = {}) {
    await mkdir(to, { recursive: true });
    const entries = await readdir(from, { withFileTypes: true });

    for (const entry of entries) {
        if (SKIP.has(entry.name)) continue;
        // 模板里的框架拷贝不要，统一从工厂根拿
        if (skipFramework && entry.name === 'framework' && path.basename(from) === 'src') continue;

        const src = path.join(from, entry.name);
        const dst = path.join(to, entry.name);

        if (entry.isDirectory()) {
            await copyTree(src, dst, { skipFramework });
        } else if (entry.isFile()) {
            await cp(src, dst);
        }
    }
}

/** 递归替换文本文件里的占位符 */
async function replaceInTree(dir, replacements) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === 'node_modules') continue;
            await replaceInTree(full, replacements);
            continue;
        }

        // 只处理文本类文件
        if (!/\.(ts|tsx|js|mjs|cjs|json|html|css|md)$/.test(entry.name)) continue;

        let content = await readFile(full, 'utf8');
        let changed = false;
        for (const [from, to] of Object.entries(replacements)) {
            if (content.includes(from)) {
                content = content.split(from).join(to);
                changed = true;
            }
        }
        if (changed) await writeFile(full, content, 'utf8');
    }
}

/** 框架里所有"按形态取舍"的子目录 */
const ALL_RENDERER_DIRS = ['render-phaser', 'render-three', 'render-babylon', 'ui-react', 'ui-rex'];

/**
 * lock 里的 `renderers` 必须是**框架目录名**，不是引擎名。
 *
 * 历史坑：这里曾写过 `['three', 'react']`（引擎名），而 `hgf-sync.mjs` 的
 * `detectRenderers()` 只认目录名，过滤后得到 `[]`，于是新项目第一次
 * `hgf-sync` 就把 `render-three` 删了，`ui-react/three-host.tsx` 还 import 着它。
 *
 * 现在两边共用同一份词汇：`ALL_RENDERER_DIRS`（= hgf-sync 的 `OPTIONAL_DIRS`）。
 * `keepFrameworkDirs` 本身就是这份词汇的子集，所以 lock 直接抄它，
 * 不再单独维护第二个列表——两个列表就是上次漂移的来源。
 */
function lockRenderersOf(meta) {
    return [...meta.keepFrameworkDirs];
}

/**
 * 保留某基座目录时，里面这些文件也要删（引擎专属）。
 * 文件级白名单的原因：ui-react/three-host.tsx import three，
 * text_idle（零引擎）保留 ui-react/runtime-store 却删 render-three 就会编译炸——
 * 目录级裁剪管不住这种跨目录依赖（实测踩到）。
 */
const ENGINE_ONLY_FILES = ['ui-react/three-host.tsx'];

async function copyFramework(targetDir, meta) {
    const { rm } = await import('node:fs/promises');
    const dst = path.join(targetDir, 'src', 'framework', 'hgf');
    await mkdir(path.dirname(dst), { recursive: true });

    await copyTree(FRAMEWORK, dst);

    // 只保留该模板需要的基座：不在白名单里的一律删掉。
    // 用白名单而不是"删掉某个列表"，避免新增基座目录时忘了加进删除列表。
    for (const dir of ALL_RENDERER_DIRS) {
        if (!meta.keepFrameworkDirs.includes(dir)) {
            await rm(path.join(dst, dir), { recursive: true, force: true });
        }
    }

    // 保留目录里的引擎专属文件也要删（如 three-host 属于 ui-react 但只服务 three）
    for (const rel of ENGINE_ONLY_FILES) {
        if (!meta.keepFrameworkDirs.includes('render-three')) {
            await rm(path.join(dst, rel), { force: true });
        }
    }

    // 测试与 tsconfig 不随库走
    await rm(path.join(dst, 'tsconfig.json'), { force: true });
    await removeMatching(dst, /\.test\.ts$/);

    return dst;
}

async function removeMatching(dir, pattern) {
    const { rm } = await import('node:fs/promises');
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await removeMatching(full, pattern);
        else if (pattern.test(entry.name)) await rm(full, { force: true });
    }
}

function buildAgents(meta, name, version, templateId) {
    const lines = [
        `# AGENTS.md · ${name}`,
        '',
        `本项目从 \`h5-game-factory\` 的 \`${templateId}\` 模板生出（${meta.label}），`,
        `框架版本 ${version}（记在 \`hgf_lock.json\`）。`,
        '',
        '## 先读什么',
        '',
        `- 工厂里的 \`docs/00-框架方案.md\`：分层与形态判断`,
        `- 工厂里的 \`docs/${meta.doc}.md\`：这个模板的实测结论`,
        '- 本文件：你只该改哪几个文件',
        '',
        '## 一个游戏只改这几处',
        '',
        '| 位置 | 管什么 |',
        '|---|---|',
        `| \`src/game/data/**\`（\`game-data.ts\` 为聚合入口） | ${meta.domainDesc} |`,
        `| \`${meta.stateFile}\` | 玩法规则、\`do_*\`、存档字段 |`,
    ];

    if (meta.sceneFile) lines.push(`| \`${meta.sceneFile}\` | 3D 场景：光照、模型、每帧推进、碰撞 |`);
    if (meta.pageDir) lines.push(`| \`${meta.pageDir}/*.ts\` | 页面（继承 \`BasePage\`） |`);
    if (meta.uiDir) lines.push(`| \`${meta.uiDir}/*.tsx\` | React 面板 |`);
    lines.push(`| \`${meta.themeFile}\` | 配色、字号、间距 |`);
    lines.push('');
    lines.push('`src/framework/hgf/`、场景装配、存档接线**不要改**。');
    lines.push('');
    lines.push('## 硬规则');
    lines.push('');
    lines.push('1. **玩法规则只写在 domain**。页面/组件里出现 `coins -= x` 一律打回。');
    lines.push('2. **UI 不改状态**：只 `dispatch(command)`，状态变了由框架同步。');
    lines.push('3. **数字走 `formatNumber()`**，不自己拼万/亿。');
    lines.push('4. **颜色字号只从主题出**（`theme/tokens.ts` 或 Tailwind `@theme`），不写字面色值。');
    lines.push('5. **不改 `src/framework/hgf/`**。要改 → 回工厂改 → `tools/hgf-sync.mjs <本项目>`。');
    lines.push('6. **存档加字段不用迁移**；改字段名/语义必须写迁移并升 `VERSION`。');
    lines.push('7. **`src/game/data/**` 运行时只读**；`game-data.ts` 只做聚合导出，不许在规则代码里改数据模块。');
    lines.push('8. **多语言走 i18n 包装**：中文原文作 key，新增文案补 `src/game/i18n-dict.ts`，数字走 `fmt()`。');
    lines.push('9. **改完跑测试**：`npx vitest run` + 下面的 verify，红了不许提交。');
    lines.push('');
    lines.push('## 每次改完跑什么');
    lines.push('');
    lines.push('```bash');
    lines.push(`npx vite --port ${meta.devPort}`);
    for (const cmd of meta.verify) lines.push(cmd);
    lines.push('npx vite build');
    lines.push('```');
    lines.push('');
    lines.push('## 同步框架');
    lines.push('');
    lines.push('```bash');
    lines.push('# 在工厂里执行');
    lines.push(`node tools/hgf-sync.mjs ${path.relative(ROOT, '.') === '' ? '' : ''}<本项目路径> --check   # 只看有没有漂移`);
    lines.push(`node tools/hgf-sync.mjs <本项目路径>                    # 覆盖到最新框架`);
    lines.push('```');
    lines.push('');
    lines.push('## 提交');
    lines.push('');
    lines.push('`feat:/fix:/balance:/ui:/docs:/test:/chore:` + 中文描述；正文写改了哪些文件、verify 结果。');
    lines.push('');

    return lines.join('\n');
}

async function main() {
    const args = parseArgs(process.argv.slice(2));

    if (!args.out || !args.name) {
        console.error(`用法：node tools/new-game.mjs --template <${Object.keys(TEMPLATE_META).join('|')}> --out <目录> --name "游戏名"`);
        process.exit(2);
    }

    const meta = TEMPLATE_META[args.template];
    if (!meta) {
        console.error(`未知模板：${args.template}。可选：${Object.keys(TEMPLATE_META).join(', ')}`);
        process.exit(2);
    }

    const templateDir = path.join(TEMPLATES, args.template);
    if (!existsSync(templateDir)) {
        console.error(`模板目录不存在：${templateDir}`);
        process.exit(2);
    }

    const outDir = path.resolve(args.out);
    if (existsSync(outDir) && (await stat(outDir)).isDirectory()) {
        const entries = await readdir(outDir);
        if (entries.length > 0) {
            console.error(`目标目录非空：${outDir}\n请换一个目录，或先自行清空。`);
            process.exit(2);
        }
    }

    const version = (await readFile(VERSION_FILE, 'utf8')).trim();
    const slug = path.basename(outDir);

    console.log(`新建 ${args.template} → ${outDir}`);

    // 1. 复制模板（跳过框架与产物）
    await copyTree(templateDir, outDir, { skipFramework: true });
    console.log('  模板文件已复制');

    // 2. 框架从工厂根拷
    await copyFramework(outDir, meta);
    console.log('  框架已同步');

    // 2.5 把 tsconfig.base.json 一起拷过来：模板里的 `extends: ../../tsconfig.base.json`
    // 脱离工厂目录就失效了（实测报 "Cannot read file"）
    await cp(path.join(ROOT, 'tsconfig.base.json'), path.join(outDir, 'tsconfig.base.json'));
    await replaceInTree(outDir, { '../../tsconfig.base.json': './tsconfig.base.json' });
    console.log('  tsconfig.base.json 已随项目复制');

    // 3. 替换名字
    await replaceInTree(outDir, {
        '{{GAME_NAME}}': args.name,
        'ui-flat-template': slug,
        'three-ui-template': slug,
        'three-wave-template': slug,
        'ui_flat · 我的小店': args.name,
        'three_ui · 我的小店': args.name,
    });
    console.log('  项目名已替换');

    // 4. 写 lock
    const lock = {
        frameworkVersion: version,
        template: args.template,
        templateLabel: meta.label,
        renderers: lockRenderersOf(meta),
        syncedAt: new Date().toISOString().slice(0, 10),
        source: 'h5-game-factory/framework/hgf',
    };
    await writeFile(path.join(outDir, 'hgf_lock.json'), `${JSON.stringify(lock, null, 2)}\n`, 'utf8');

    // 5. 写 AGENTS.md
    await writeFile(path.join(outDir, 'AGENTS.md'), buildAgents(meta, args.name, version, args.template), 'utf8');
    console.log('  AGENTS.md 已生成');

    // 5.5 可选：把 CCGS 开发框架安装到新项目根目录
    if (args.ccgs) {
        if (!existsSync(path.join(CCGS_DIR, '.git'))) {
            console.error('  CCGS submodule 未初始化，无法安装。请先运行 git submodule update --init --recursive');
            process.exit(2);
        }
        const ccgsArgs = [CCGS_SYNC, outDir];
        if (args.profile) ccgsArgs.push('--profile', args.profile);
        await execFileAsync(process.execPath, ccgsArgs, { cwd: ROOT, stdio: 'inherit' });
        console.log('  CCGS 已安装到项目根目录');
    }

    // 6. git init
    if (args.git) {
        try {
            await execFileAsync('git', ['init', '-q'], { cwd: outDir });
            await execFileAsync('git', ['add', '-A'], { cwd: outDir });
            await execFileAsync(
                'git',
                ['commit', '-q', '-m', `chore: 从 h5-game-factory 生成（${args.template} v${version}）`],
                { cwd: outDir },
            );
            console.log('  git 仓库已初始化');
        } catch (error) {
            console.warn(`  git 初始化跳过：${error instanceof Error ? error.message : error}`);
        }
    }

    if (args.ccgs) {
        console.log('  CCGS 已安装；版本锁定在 docs/framework-lock.json');
    }
    console.log('');
    console.log('下一步：');
    console.log(`  cd ${path.relative(process.cwd(), outDir)}`);
    console.log('  npm install');
    console.log(`  npx vite --port ${meta.devPort}`);
    console.log(`  ${meta.verify[0]}`);
}

main().catch((error) => {
    console.error(error);
    process.exit(3);
});
