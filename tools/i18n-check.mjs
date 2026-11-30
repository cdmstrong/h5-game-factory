#!/usr/bin/env node
/**
 * 轻量 i18n 漏翻检查（advisory）。
 *
 * 从项目的 src/game、src/ui、src/scenes 里扫中文字符串字面量，
 * 对照 src/game/i18n-dict.ts 的英文词典 key。
 *
 * 默认不阻断：模板仍有很多历史文案未逐条接入 t()。
 * 用 --strict 时在漏翻时退出 1，适合已经完成迁移的项目。
 */

import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const project = path.resolve(process.argv[2] ?? '.');
const strict = process.argv.includes('--strict');
const dictPath = path.join(project, 'src', 'game', 'i18n-dict.ts');

if (!existsSync(dictPath)) {
    console.log(`i18n: NOT ASSESSED — 没有 ${path.relative(project, dictPath)}`);
    process.exit(0);
}

async function walk(dir, exts) {
    if (!existsSync(dir)) return [];
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...(await walk(full, exts)));
        else if (exts.some((e) => entry.name.endsWith(e))) out.push(full);
    }
    return out;
}

function parseDictKeys(text) {
    const keys = new Set();
    // export const EN_DICT: Dict = { ... }
    const body = text.match(/export\s+const\s+EN_DICT[^=]*=\s*\{([\s\S]*?)\n\};/)?.[1] ?? '';
    const lineRe = /^\s*(?:(['"])(.+?)\1|([^\s:]+))\s*:/;
    for (const line of body.split('\n')) {
        const m = line.match(lineRe);
        if (!m) continue;
        const key = m[2] ?? m[3];
        if (/[一-龥]/.test(key)) keys.add(key);
    }
    return keys;
}

function extractChineseStrings(text) {
    const out = new Set();
    const re = /(['"`])([^'"`\n]*[一-龥][^'"`\n]*)\1/g;
    let m;
    while ((m = re.exec(text))) {
        const raw = m[2].trim();
        if (!raw || raw.length > 60) continue;
        out.add(raw);
    }
    return out;
}

const dictText = await readFile(dictPath, 'utf8');
const dictKeys = parseDictKeys(dictText);
const files = [
    ...(await walk(path.join(project, 'src', 'game'), ['.ts', '.tsx'])),
    ...(await walk(path.join(project, 'src', 'ui'), ['.ts', '.tsx'])),
    ...(await walk(path.join(project, 'src', 'scenes'), ['.ts', '.tsx'])),
].filter((f) => !f.endsWith(path.join('game', 'i18n-dict.ts')));

const all = new Set();
for (const file of files) {
    const text = await readFile(file, 'utf8');
    for (const s of extractChineseStrings(text)) all.add(s);
}

const missing = [...all].filter((s) => /[一-龥]/.test(s) && !dictKeys.has(s)).sort();
console.log(`i18n: ${dictKeys.size} keys, ${all.size} Chinese strings, ${missing.length} missing`);
if (missing.length) {
    console.log('未翻译（需加入 src/game/i18n-dict.ts，或改成 t()/tFormat() 可识别的模板）：');
    for (const s of missing.slice(0, 200)) console.log(`  - ${s}`);
    if (missing.length > 200) console.log(`  … 还有 ${missing.length - 200} 条`);
}
if (strict && missing.length) process.exit(1);
