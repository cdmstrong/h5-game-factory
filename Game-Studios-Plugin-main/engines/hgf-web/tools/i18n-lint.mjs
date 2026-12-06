#!/usr/bin/env node
/**
 * i18n 调用 lint：禁止把非字面量传给翻译函数。
 *
 * 中文原文即 key 的方案下，最常见的 bug 是：
 *   t(`库存 ${n} 份`)  // 查的是动态串，永远翻不到
 *   t(result.msg)      // 如果 msg 是拼接结果，查不到
 *
 * 本工具用 TypeScript AST 扫描，忽略注释，要求：
 *   t('字面量') / tr('字面量') / tFormat('模板字面量', ...) / trFormat('模板字面量', ...)
 *
 * 允许变量的地方只有包装层本身：
 *   src/game/i18n.ts
 *   src/scenes/base-page.ts（ui_flat 的 this.tr wrapper）
 *
 * 用法：
 *   node tools/i18n-lint.mjs <project>
 *   node tools/i18n-lint.mjs --all
 */

import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TEMPLATES_DIR = path.join(ROOT, 'templates');

function parseArgs(argv) {
    const args = { targets: [] };
    for (const raw of argv) {
        if (raw === '--all') {
            args.targets.push(...TEMPLATE_DIRS_CACHE);
        } else if (!raw.startsWith('-')) {
            args.targets.push(path.resolve(raw));
        }
    }
    return args;
}

// Read template dirs lazily when --all is used.
const TEMPLATE_DIRS_CACHE = existsSync(TEMPLATES_DIR)
    ? (await readdir(TEMPLATES_DIR, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory() && existsSync(path.join(TEMPLATES_DIR, entry.name, 'package.json')))
        .map((entry) => path.join(TEMPLATES_DIR, entry.name))
    : [];

async function walk(dir, exts) {
    if (!existsSync(dir)) return [];
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...(await walk(full, exts)));
        else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
    }
    return out;
}

function isLiteralArg(node) {
    return (
        node &&
        (node.kind === ts.SyntaxKind.StringLiteral ||
            node.kind === ts.SyntaxKind.NoSubstitutionTemplateLiteral)
    );
}

function isWrapperFile(project, rel) {
    const normalized = rel.split(path.sep).join('/');
    const relToProject = path.relative(project, ROOT).split(path.sep).join('/') || '';
    return (
        normalized === 'src/game/i18n.ts' ||
        normalized === 'src/scenes/base-page.ts' ||
        (relToProject.startsWith('templates/') && normalized.endsWith('/src/game/i18n.ts')) ||
        (relToProject.startsWith('templates/') && normalized.endsWith('/src/scenes/base-page.ts'))
    );
}

function callName(expr) {
    if (ts.isIdentifier(expr)) return expr.text;
    if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.name)) return expr.name.text;
    return null;
}

async function lintProject(project) {
    const relRoots = ['src/game', 'src/ui', 'src/scenes'];
    const files = [];
    for (const relRoot of relRoots) files.push(...(await walk(path.join(project, relRoot), ['.ts', '.tsx'])));

    const violations = [];

    for (const file of files) {
        const rel = path.relative(project, file);
        if (rel.split(path.sep).join('/').endsWith('/src/framework/')) continue;
        const text = await readFile(file, 'utf8');
        const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
        const wrapper = isWrapperFile(project, rel);

        const visit = (node) => {
            if (ts.isCallExpression(node)) {
                const name = callName(node.expression);
                if (name === 't' || name === 'tr' || name === 'tFormat' || name === 'trFormat') {
                    const first = node.arguments[0];
                    const isCallToWrapper = name === 'tr' && ts.isPropertyAccessExpression(node.expression);
                    if (!wrapper && !(isCallToWrapper && isLiteralArg(first)) && !isLiteralArg(first)) {
                        const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
                        violations.push({
                            file: rel,
                            line: line + 1,
                            text: node.getText(sf).split('\n')[0],
                            message: `${name}() 第一参数必须是字符串字面量或不含插值的模板字面量`,
                        });
                    }
                }
            }
            ts.forEachChild(node, visit);
        };
        visit(sf);
    }

    return { project, violations };
}

const args = parseArgs(process.argv.slice(2));
if (args.targets.length === 0) {
    console.error('用法：node tools/i18n-lint.mjs <project> | --all');
    process.exit(2);
}

const results = [];
for (const target of args.targets) results.push(await lintProject(target));

let failed = false;
for (const result of results) {
    const label = path.relative(ROOT, result.project) || result.project;
    if (result.violations.length === 0) {
        console.log(`✅ ${label} · i18n 调用合规`);
        continue;
    }
    failed = true;
    console.error(`❌ ${label} · ${result.violations.length} 处违规`);
    for (const v of result.violations) {
        console.error(`  ${v.file}:${v.line}  ${v.message}`);
        console.error(`    ${v.text}`);
    }
}

if (failed) process.exit(1);
