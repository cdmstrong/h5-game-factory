/**
 * Spike B 验证：React 19 StrictMode × Phaser / Three 宿主。
 *
 * 分三段：
 *   1. 默认（StrictMode 开）：验证不重复挂载、不残留 canvas
 *   2. ?nostrict 对比：验证关闭 StrictMode 时的基线
 *   3. 交互：DOM 按钮、Three 射线拾取、模式切换（卸载/重建）
 */
const path = require('node:path');
const fs = require('node:fs');

const BASE = process.env.SPIKE_B_URL ?? 'http://127.0.0.1:5192/';

async function openBrowser(chromium) {
    try {
        return await chromium.launch({ headless: true, channel: 'chrome' });
    } catch {
        return await chromium.launch({ headless: true });
    }
}

async function readProbes(page) {
    return page.evaluate(() => window.__SPIKE_B__?.probes ?? []);
}

async function runScenario(browser, { label, url, strict }) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(`${e.name}: ${e.message}`));
    page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`[console] ${m.text()}`);
    });

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SPIKE_B__), { timeout: 20000 });
    await page.waitForTimeout(900);

    const probes = await readProbes(page);
    const result = { label, strict, probes, errors: [...errors], checks: [] };

    const add = (name, ok, detail) => result.checks.push({ name, ok, detail });

    // canvas 数量：StrictMode 下 Three 只允许一个
    const canvasCount = await page.evaluate(() => document.querySelectorAll('[data-testid="three-host"] canvas').length);
    add('Three 容器内 canvas 数', canvasCount === 1, `${canvasCount} 个`);

    // WebGL 上下文数量
    const webglCount = await page.evaluate(() => {
        const canvases = [...document.querySelectorAll('canvas')];
        return canvases.filter((c) => {
            const gl = c.getContext('webgl2') || c.getContext('webgl');
            return Boolean(gl);
        }).length;
    });
    add('WebGL 上下文数', webglCount <= 1, `${webglCount} 个（>1 就是泄漏）`);

    // DOM 面板按钮
    await page.click('[data-testid="buy-button"]');
    await page.click('[data-testid="buy-button"]');
    const coins = await page.textContent('body');
    add('DOM 面板按钮可用', /12/.test(coins ?? ''), '点击两次后 coins=12');

    // Three 射线拾取
    await page.evaluate(() => {
        // 从暴露的屏幕坐标点击
    });
    const pick = await page.evaluate(() => window.__SPIKE_B_PICK__);
    let picked = false;
    if (pick) {
        await page.mouse.click(pick.x, pick.y);
        await page.waitForTimeout(200);
        const after = await readProbes(page);
        picked = after.some((p) => p.name === 'Three 射线拾取命中');
    }
    add('Three 射线拾取', picked, pick ? `点击 (${Math.round(pick.x)}, ${Math.round(pick.y)})` : '没有拿到拾取坐标');

    // 切到 Phaser：Three 应被卸载，Phaser canvas 出现
    await page.click('[data-testid="mode-switch"] button:nth-child(2)');
    await page.waitForTimeout(1200);
    const afterSwitch = await page.evaluate(() => ({
        threeCanvases: document.querySelectorAll('[data-testid="three-host"] canvas').length,
        phaserCanvases: document.querySelectorAll('[data-testid="phaser-host"] canvas').length,
        webgl: [...document.querySelectorAll('canvas')].filter((c) => {
            return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
        }).length,
    }));
    add('切到 Phaser 后 Three canvas 已移除', afterSwitch.threeCanvases === 0, `${afterSwitch.threeCanvases} 个`);
    add('Phaser canvas 只有 1 个', afterSwitch.phaserCanvases === 1, `${afterSwitch.phaserCanvases} 个`);
    add('切换后 WebGL 上下文无累积', afterSwitch.webgl <= 1, `${afterSwitch.webgl} 个`);

    // 切回 Three
    await page.click('[data-testid="mode-switch"] button:nth-child(1)');
    await page.waitForTimeout(1200);
    const back = await page.evaluate(() => ({
        three: document.querySelectorAll('[data-testid="three-host"] canvas').length,
        phaser: document.querySelectorAll('[data-testid="phaser-host"] canvas').length,
    }));
    add('切回 Three 后恢复', back.three === 1 && back.phaser === 0, `three=${back.three} phaser=${back.phaser}`);

    const shots = path.join(__dirname, '..', 'shots');
    fs.mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: path.join(shots, `spike-b-${label}.png`) });

    await page.close();
    return result;
}

async function main() {
    const { chromium } = require('playwright');
    const browser = await openBrowser(chromium);

    const scenarios = [
        { label: 'strict', url: `${BASE}`, strict: true },
        { label: 'nostrict', url: `${BASE}?nostrict`, strict: false },
    ];

    const results = [];
    for (const scenario of scenarios) {
        results.push(await runScenario(browser, scenario));
    }

    // 汇总
    let failed = 0;
    for (const r of results) {
        console.log(`\n=== ${r.label}（StrictMode=${r.strict ? 'on' : 'off'}）===`);
        for (const p of r.probes) {
            console.log(`${p.ok ? '✅' : '❌'} [probe] ${p.name} · ${p.detail}`);
            if (!p.ok) failed += 1;
        }
        for (const c of r.checks) {
            console.log(`${c.ok ? '✅' : '❌'} [check] ${c.name} · ${c.detail}`);
            if (!c.ok) failed += 1;
        }
        if (r.errors.length) {
            console.log(`⚠️  页面错误 ${r.errors.length} 条：`);
            for (const e of r.errors.slice(0, 6)) console.log(`   ${e}`);
        }
    }

    console.log(`\n总计：${failed === 0 ? '✅ 全部通过' : `❌ ${failed} 项失败`}`);
    await browser.close();
    process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
    console.error(error);
    process.exit(3);
});
