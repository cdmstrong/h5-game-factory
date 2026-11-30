/**
 * 无头浏览器验证 Spike A。
 *
 * 做三件事：
 *   1. 读 window.__SPIKE_A__（组件创建结果）
 *   2. 真实点击画布上的按钮，确认 pointer 事件链路通
 *   3. 截图，用于目检排版与字体
 *
 * 用系统 Chrome（channel: 'chrome'），避免额外下载浏览器。
 */
const path = require('node:path');
const fs = require('node:fs');

async function openBrowser(chromium) {
    try {
        return await chromium.launch({ headless: true, channel: 'chrome' });
    } catch {
        return await chromium.launch({ headless: true });
    }
}

async function main() {
    const url = process.argv[2] ?? 'http://127.0.0.1:5191/';
    let chromium;
    try {
        ({ chromium } = require('playwright'));
    } catch {
        console.error('缺少 playwright。运行：npm i -D playwright');
        process.exit(2);
    }

    const browser = await openBrowser(chromium);
    const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 2 });

    const logs = [];
    page.on('console', (msg) => logs.push(`[${msg.type()}] ${msg.text()}`));
    page.on('pageerror', (err) => logs.push(`[pageerror] ${err.message}`));

    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SPIKE_A__), { timeout: 20000 });

    const result = await page.evaluate(() => window.__SPIKE_A__);

    // 真实点击：canvas 是 FIT 居中的，按 getBoundingClientRect 换算设计坐标 → 屏幕坐标
    const hitPoint = await page.evaluate(() => {
        const canvas = document.querySelector('#game canvas');
        const hit = window.__SPIKE_A_HIT__;
        if (!canvas || !hit) return null;
        const rect = canvas.getBoundingClientRect();
        const scale = rect.width / 720;
        return {
            x: rect.left + (hit.x + hit.width / 2) * scale,
            y: rect.top + (hit.y + hit.height / 2) * scale,
            scale,
            world: { x: hit.x, y: hit.y, w: hit.width, h: hit.height },
        };
    });

    let clicked = false;
    if (hitPoint) {
        await page.mouse.click(hitPoint.x, hitPoint.y);
        await page.waitForTimeout(120);
        clicked = logs.some((line) => line.includes('pointerup 已触发'));
    }

    const shots = path.join(__dirname, '..', 'shots');
    fs.mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: path.join(shots, 'spike-a.png') });

    const failed = result.probes.filter((p) => !p.ok);
    console.log(JSON.stringify({ ...result, click: { attempted: Boolean(hitPoint), hitPoint, clicked } }, null, 2));

    if (failed.length > 0) {
        console.log('\n--- 失败项 ---');
        for (const f of failed) console.log(`❌ ${f.name}\n   ${f.detail}`);
    }
    console.log(`\n点击链路：${clicked ? '✅ 命中' : '❌ 未命中'}`);
    console.log(`截图：${path.join(shots, 'spike-a.png')}`);

    if (process.env.SPIKE_VERBOSE) {
        console.log('\n--- 控制台 ---');
        for (const line of logs.slice(-40)) console.log(line);
    }

    await browser.close();
    process.exit(failed.length > 0 || !clicked ? 1 : 0);
}

main().catch((error) => {
    console.error(error);
    process.exit(3);
});
