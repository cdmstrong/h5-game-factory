/**
 * 存档闭环：写档 → 刷新 → 恢复。
 *
 * 单独一个脚本，因为它必须**两次导航到同一个页面**，
 * 和主 smoke 的"一次会话走完"是两回事。
 */
const path = require('node:path');

const URL = process.env.UI_FLAT_URL ?? 'http://127.0.0.1:5193/';

async function openBrowser(chromium) {
    try {
        return await chromium.launch({ headless: true, channel: 'chrome' });
    } catch {
        return await chromium.launch({ headless: true });
    }
}

async function main() {
    const { chromium } = require('playwright');
    const browser = await openBrowser(chromium);
    const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1 });

    const checks = [];
    const check = (name, ok, detail) => {
        checks.push({ name, ok, detail });
        console.log(`${ok ? '✅' : '❌'} ${name} · ${detail}`);
    };

    // —— 第一次：清档 → 新开 → 买货 → 等自动存盘
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SPIKE_UI_FLAT__), { timeout: 20000 });

    await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
            if (key.startsWith('ui-flat:')) localStorage.removeItem(key);
        }
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SPIKE_UI_FLAT__), { timeout: 20000 });
    await page.waitForTimeout(600);

    const fresh = await page.evaluate(() => window.__SPIKE_UI_FLAT__);
    check('清档后按新档开始', fresh.coins === 100, `coins=${fresh.coins}`);

    // 买三次货（每次 5 份，苹果 4 金币 → 60）
    for (let i = 0; i < 3; i += 1) {
        await page.mouse.click(617, 424);
        await page.waitForTimeout(220);
    }
    const afterBuy = await page.evaluate(() => window.__SPIKE_UI_FLAT__);
    check('买入后金币下降', afterBuy.coins < 100, `coins=${afterBuy.coins}`);

    // 等自动存盘（5s 间隔）+ 强制写一次
    await page.waitForTimeout(5600);
    const saved = await page.evaluate(() => {
        const raw = localStorage.getItem('ui-flat:save');
        return raw ? JSON.parse(raw) : null;
    });
    check('存档已落盘', Boolean(saved?.data), saved ? `coins=${saved.data.coins} v${saved.version}` : '没有 ui-flat:save');

    // —— 第二次：刷新页面，应恢复到刚才的进度
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SPIKE_UI_FLAT__), { timeout: 20000 });
    await page.waitForTimeout(1200);

    const restored = await page.evaluate(() => window.__SPIKE_UI_FLAT__);
    check(
        '刷新后恢复进度',
        restored.coins >= afterBuy.coins,
        `刷新前 ${afterBuy.coins} → 刷新后 ${restored.coins}（含离线收益）`,
    );
    check('恢复后页面仍在', restored.pageCount === 3, `页面 ${restored.pageCount} 个`);

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\n总计：${failed === 0 ? '✅ 全部通过' : `❌ ${failed} 项失败`}`);
    await browser.close();
    process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
    console.error(e);
    process.exit(3);
});
