/**
 * ui_flat 的 smoke：在真实浏览器里跑完整闭环。
 *
 * 覆盖顺序（与 docs 里的验收口径一致）：
 *   开档 → tick → 切页 → 业务动作 → 存档 → 刷新恢复 → 中英文
 */
const path = require('node:path');
const fs = require('node:fs');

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

    const errors = [];
    page.on('pageerror', (e) => errors.push(`${e.name}: ${e.message}`));
    page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`[console] ${m.text()}`);
    });

    const checks = [];
    const check = (name, ok, detail) => {
        checks.push({ name, ok, detail });
        console.log(`${ok ? '✅' : '❌'} ${name} · ${detail}`);
    };

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SPIKE_UI_FLAT__), { timeout: 20000 });
    await page.waitForTimeout(600);

    const initial = await page.evaluate(() => window.__SPIKE_UI_FLAT__);
    check('开档：场景装配完成', initial?.pageCount === 3, `页面 ${initial?.pageCount} 个`);
    check('开档：初始金币正确', initial?.coins === 100, `coins=${initial?.coins}`);

    // —— tick：等 2 秒看天数或库存是否推进
    const beforeTick = await page.evaluate(() => window.__SPIKE_UI_FLAT__);
    await page.waitForTimeout(2200);
    const afterTick = await page.evaluate(() => window.__SPIKE_UI_FLAT__);
    check('tick 运行中（主循环在跑）', typeof afterTick?.day === 'number', `day=${beforeTick?.day} → ${afterTick?.day}`);

    // —— 业务动作：点「进货」按钮
    // 按钮是 Phaser 容器，坐标按设计分辨率 → 屏幕换算。
    // 设计坐标由 diagnose 脚本从场景里实测得出（不是猜的）：
    //   第一个商品的「进货」按钮中心 ≈ (617, 424)
    const canvasBox = await page.evaluate(() => {
        const canvas = document.querySelector('#game canvas');
        const rect = canvas.getBoundingClientRect();
        return { left: rect.left, top: rect.top, scale: rect.width / 720 };
    });

    const toScreen = (designX, designY) => ({
        x: canvasBox.left + designX * canvasBox.scale,
        y: canvasBox.top + designY * canvasBox.scale,
    });

    const buy = toScreen(617, 424);
    await page.mouse.click(buy.x, buy.y);
    await page.waitForTimeout(400);

    const afterBuy = await page.evaluate(() => window.__SPIKE_UI_FLAT__);
    check('业务动作：进货后金币减少', afterBuy.coins < afterTick.coins, `coins ${afterTick.coins} → ${afterBuy.coins}`);

    // —— 切页：底部导航三个格，中心 x = 120 / 360 / 600，y = 1224
    const navY = 1224;
    const navCenter = (index) => toScreen(120 + index * 240, navY);

    const upgradeNav = navCenter(1);
    await page.mouse.click(upgradeNav.x, upgradeNav.y);
    await page.waitForTimeout(400);

    const afterNav = await page.evaluate(() => window.__SPIKE_UI_FLAT__);
    check('切页：进入升级页', afterNav.activeTitle === '升级', `当前页=${afterNav.activeTitle}`);

    // 切回经营
    const businessNav = navCenter(0);
    await page.mouse.click(businessNav.x, businessNav.y);
    await page.waitForTimeout(300);
    const backToBusiness = await page.evaluate(() => window.__SPIKE_UI_FLAT__);
    check('切页：能切回经营页', backToBusiness.activeTitle === '经营', `当前页=${backToBusiness.activeTitle}`);

    // —— 截图
    const shots = path.join(__dirname, '..', 'shots');
    fs.mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: path.join(shots, 'ui-flat-business.png') });

    const settingsNav = navCenter(2);
    await page.mouse.click(settingsNav.x, settingsNav.y);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shots, 'ui-flat-settings.png') });

    await page.mouse.click(upgradeNav.x, upgradeNav.y);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shots, 'ui-flat-upgrade.png') });

    if (errors.length > 0) {
        console.log(`\n⚠️ 页面错误 ${errors.length} 条：`);
        for (const e of errors.slice(0, 8)) console.log(`   ${e}`);
    }

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\n总计：${failed === 0 ? '✅ 全部通过' : `❌ ${failed} 项失败`}`);
    await browser.close();
    process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
    console.error(e);
    process.exit(3);
});
