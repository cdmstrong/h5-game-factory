/**
 * Spike C 验证：双 canvas 合成 + 输入路由 + 坐标换算。
 * 详细结论见 RESULTS.md。
 */
const path = require('node:path');
const fs = require('node:fs');

const URL = process.env.SPIKE_C_URL ?? 'http://127.0.0.1:5195/';

async function main() {
    const { chromium } = require('playwright');
    let browser;
    try {
        browser = await chromium.launch({ headless: true, channel: 'chrome' });
    } catch {
        browser = await chromium.launch({ headless: true });
    }

    const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__NDC__ && window.__SPIKE_C__), { timeout: 20000 });
    await page.waitForTimeout(800);

    const checks = [];
    const check = (name, ok, detail) => {
        checks.push({ name, ok });
        console.log(`${ok ? '✅' : '❌'} ${name} · ${detail}`);
    };

    const base = await page.evaluate(() => ({
        canvasCount: document.querySelectorAll('canvas').length,
        threePE: document.querySelector('.three-layer canvas')?.style.pointerEvents,
    }));
    check('双 canvas 就绪', base.canvasCount === 2, `${base.canvasCount} 个`);
    check('Three 层不收输入', base.threePE === 'none', `pointer-events=${base.threePE}`);

    const ndc = await page.evaluate(() => window.__NDC__);
    const toDesign = (n) => ({ x: Math.round(((n.x + 1) / 2) * 720), y: Math.round(((1 - n.y) / 2) * 1280) });
    const blue = toDesign(ndc.blue);
    const amber = toDesign(ndc.amber);

    await page.mouse.click(blue.x, blue.y);
    await page.waitForTimeout(300);
    let s = await page.evaluate(() => window.__SPIKE_C__);
    check('3D 拾取：蓝方块', s.lastHit === 'cube-blue' && s.threePicks === 1, `hit=${s.lastHit}`);

    await page.mouse.click(amber.x, amber.y);
    await page.waitForTimeout(300);
    s = await page.evaluate(() => window.__SPIKE_C__);
    check('3D 拾取：琥珀方块', s.lastHit === 'cube-amber' && s.threePicks === 2, `hit=${s.lastHit}`);

    await page.mouse.click(blue.x, blue.y + 260);
    await page.waitForTimeout(300);
    s = await page.evaluate(() => window.__SPIKE_C__);
    check('3D 空白不误报', s.threePicks === 2, `picks=${s.threePicks}`);

    await page.mouse.click(590, 210);
    await page.waitForTimeout(300);
    s = await page.evaluate(() => window.__SPIKE_C__);
    check('HUD 按钮独立响应', s.phaserClicks === 1, `clicks=${s.phaserClicks}`);

    s = await page.evaluate(() => window.__SPIKE_C__);
    check('双上下文无丢失', s.contextLost === 0, `lost=${s.contextLost}`);

    const shots = path.join(__dirname, '..', 'shots');
    fs.mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: path.join(shots, 'spike-c.png') });

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\n总计：${failed === 0 ? '✅ 全部通过' : `❌ ${failed} 项失败`}`);
    await browser.close();
    process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
    console.error(e);
    process.exit(3);
});
