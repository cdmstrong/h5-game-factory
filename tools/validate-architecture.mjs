#!/usr/bin/env node
/**
 * 架构校验：用依赖方向钉死分层纪律。
 *
 * 检查规则（来自 docs/00 §2，全部是"违规 = 破坏分层"的硬约束）：
 *
 *   1. core / app / platform 不得 import Phaser、Three、React、RexUI、Tailwind、Zustand、DOM
 *   2. core / app 不得 import platform 之外的 render-* / ui-react
 *   3. ui-react 不得 import render-phaser / ui-rex（那是 Phaser 形态的东西）
 *   4. 模板的游戏代码不得 import 引擎适配层之外的引擎细节：
 *      - ui_flat：页面不许 import phaser4-rex-plugins（必须走 scenes/rex-ui）
 *      - three_ui：组件不许 import three（必须走 framework render-three）
 *   5. 模板不得 import phaser / three 于 framework 之外（game/main 等装配层除外）
 *
 * 纯手写实现（~200 行），不引 dependency-cruiser：
 *   规则少、路径结构固定，正则 + 目录约定比配置一个解析器更直白。
 *
 * 用法：
 *   node tools/validate-architecture.mjs              # 检查工厂 + 所有模板
 *   node tools/validate-architecture.mjs <目录>       # 只查一个项目
 *   退出码：0 通过 / 1 有违规
 */

import { readFile, readdir } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';

import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const FORBIDDEN = {
    // 引擎与 UI 库：core/app/platform 永远不碰
    engine: [/from ['"]phaser['"]/, /from ['"]three['"]/, /from ['"]phaser4-rex-plugins/, /from ['"]react/, /from ['"]react-dom/, /from ['"]zustand/, /from ['"]motion/, /from ['"]@tailwindcss/],
    // DOM API：framework 的 core/app 层必须是纯 TS
    dom: [/\bwindow\./, /\bdocument\./, /\blocalStorage\b/, /getElementById/],
};

/** 分层判定（relPath 相对项目根） */
function layerOf(relPath) {
    const norm = relPath.split(path.sep).join('/');
    // 工厂根的路径是 framework/hgf/...（无前导 /）；模板里是 src/framework/hgf/...
    if (/(^|\/)framework\/hgf\/core\//.test(norm)) return 'core';
    if (/(^|\/)framework\/hgf\/app\//.test(norm)) return 'app';
    if (/(^|\/)framework\/hgf\/platform\//.test(norm)) return 'platform';
    if (/(^|\/)framework\/hgf\/render-three\//.test(norm)) return 'render-three';
    if (/(^|\/)framework\/hgf\/ui-react\//.test(norm)) return 'ui-react';
    if (/(^|\/)framework\/hgf\/render-phaser\//.test(norm)) return 'render-phaser';
    if (/(^|\/)framework\/hgf\/ui-rex\//.test(norm)) return 'ui-rex';
    if (/(^|\/)framework\/hgf\//.test(norm)) return 'framework-other';
    return 'game';
}

/** 每层允许 import 什么 */
const ALLOWED = {
    core: [],
    app: ['core'],
    platform: ['core'],
    'render-three': ['core', 'app', 'platform'],
    'ui-react': ['core', 'app', 'platform', 'render-three'],
    'render-phaser': ['core', 'app', 'platform'],
    'ui-rex': ['core', 'app', 'platform'],
};

/** 收集所有 TS/TSX 源文件，路径统一相对项目根（layerOf 按项目根判断） */
async function collectSources(dir, projectRoot, out = []) {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) await collectSources(full, projectRoot, out);
        else if (/\.(ts|tsx)$/.test(entry.name) && !/\.d\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) {
            out.push(path.relative(projectRoot, full));
        }
    }
    return out;
}

/** 解析相对 import 的目标路径 */
function resolveImport(fromFile, specifier) {
    if (!specifier.startsWith('.')) return null;
    const resolved = path.resolve(path.dirname(fromFile), specifier);
    for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
        const candidate = `${resolved}${ext}`;
        if (existsSync(candidate) && !candidate.endsWith('.d.ts') && statSync(candidate).isFile()) {
            return candidate;
        }
    }
    return null;
}

/** 检查 game/data 目录：game-data.ts 只能是聚合入口。 */
async function checkGameDataLayout(relPath, projectRoot) {
    const violations = [];
    const norm = relPath.split(path.sep).join('/');
    const match = norm.match(/(^|\/)src\/game\/data\/([^/]+)\.ts$/);
    if (!match) return violations;

    const name = match[2];
    const content = await readFile(path.join(projectRoot, relPath), 'utf8');
    if (name === 'game-data') {
        const meaningful = content
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith('/*') && !line.startsWith('*') && !line.startsWith('*/') && !line.startsWith('//') && !line.startsWith('export * from'));
        if (meaningful.length > 0) {
            violations.push(`${relPath}  game-data.ts 只能做聚合导出，具体数值请拆到同目录模块`);
        }
        return violations;
    }

    return violations;
}

/** 检查一个文件，返回违规列表 */
async function checkFile(relPath, projectRoot) {
    const violations = [];
    const abs = path.join(projectRoot, relPath);
    let content;
    try {
        content = await readFile(abs, 'utf8');
    } catch {
        return violations;
    }

    const layer = layerOf(relPath);

    violations.push(...(await checkGameDataLayout(relPath, projectRoot)));

    // —— 规则 1：引擎无关层不许碰引擎 / UI 库
    if (layer === 'core' || layer === 'app' || layer === 'platform') {
        for (const pattern of FORBIDDEN.engine) {
            if (pattern.test(content)) {
                violations.push(`引擎无关层（${layer}）import 了被禁止的库：${pattern}`);
            }
        }
        // DOM 允许出现在 platform（storage / safe-area 需要浏览器 API）
        if (layer !== 'platform') {
            for (const pattern of FORBIDDEN.dom) {
                if (pattern.test(content)) {
                    violations.push(`${layer} 层直接使用了 DOM API：${pattern}`);
                }
            }
        }
    }

    // —— 规则 2：层间依赖方向
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
        const match = lines[i].match(/from\s+['"](\.[^'"]+)['"]/);
        if (!match) continue;
        const resolved = resolveImport(relPath, match[1]);
        if (!resolved) continue;
        const targetLayer = layerOf(path.relative(projectRoot, resolved));
        const allowed = ALLOWED[layer];
        if (allowed && targetLayer !== layer && !allowed.includes(targetLayer) && targetLayer !== 'framework-other') {
            violations.push(`${relPath}:${i + 1}  ${layer} → ${targetLayer}（方向不允许）`);
        }
    }

    // —— 规则 3：模板游戏代码不许绕过适配层
    const norm = relPath.split(path.sep).join('/');
    const projectName = path.basename(projectRoot);
    const isTemplate = projectName === 'three_ui' || projectName === 'ui_flat' || existsSync(path.join(projectRoot, 'hgf_lock.json'));
    if (isTemplate) {
        // 允许 import 引擎的位置：框架拷贝（适配层本身）+ 装配入口 + 类型声明
        const inFramework = norm.includes('framework/');
        const inAssembly = /^(src\/)?main\.(ts|tsx)$/.test(norm);
        const inTypes = /\.d\.ts$/.test(norm);

        if (!inFramework && !inAssembly && !inTypes) {
            if (projectName === 'three_ui' && /from ['"]three['"]/.test(content) && !norm.includes('game/scene/')) {
                violations.push(`${relPath}  游戏代码直接 import three（3D 场景只在 game/scene/ 里碰引擎）`);
            }
            if (projectName === 'ui_flat' && /from ['"]phaser4-rex-plugins/.test(content) && !norm.includes('types')) {
                violations.push(`${relPath}  直接 import phaser4-rex-plugins（必须走 scenes/rex-ui.ts 适配层）`);
            }
        }
    }

    return violations;
}

async function checkProject(projectRoot, label) {
    const violations = [];
    let fileCount = 0;

    const srcDir = path.join(projectRoot, 'src');
    const frameworkDir = path.join(projectRoot, 'framework');
    const targets = [];
    if (existsSync(srcDir)) targets.push(srcDir);
    if (existsSync(frameworkDir)) targets.push(frameworkDir);

    for (const base of targets) {
        const files = await collectSources(base, projectRoot);
        fileCount += files.length;
        for (const rel of files) {
            violations.push(...(await checkFile(rel, projectRoot)));
        }
    }

    return { label, fileCount, violations };
}

async function main() {
    const arg = process.argv[2];
    const projects = [];

    if (arg) {
        projects.push({ root: path.resolve(arg), label: path.basename(path.resolve(arg)) });
    } else {
        projects.push({ root: ROOT, label: 'framework（工厂）' });
        const templatesDir = path.join(ROOT, 'templates');
        if (existsSync(templatesDir)) {
            for (const entry of await readdir(templatesDir, { withFileTypes: true })) {
                if (entry.isDirectory() && existsSync(path.join(templatesDir, entry.name, 'src'))) {
                    projects.push({ root: path.join(templatesDir, entry.name), label: entry.name });
                }
            }
        }
    }

    let totalViolations = 0;
    for (const project of projects) {
        const result = await checkProject(project.root, project.label);
        if (result.violations.length === 0) {
            console.log(`✅ ${project.label} · ${result.fileCount} 个文件 · 分层合规`);
        } else {
            console.log(`❌ ${project.label} · ${result.violations.length} 处违规：`);
            for (const v of result.violations.slice(0, 10)) console.log(`   ${v}`);
            if (result.violations.length > 10) console.log(`   …共 ${result.violations.length} 处`);
        }
        totalViolations += result.violations.length;
    }

    if (totalViolations > 0) {
        console.log(`\n❌ 共 ${totalViolations} 处违规`);
        process.exit(1);
    }
    console.log('\n✅ 分层校验通过');
}

main().catch((error) => {
    console.error(error);
    process.exit(3);
});
