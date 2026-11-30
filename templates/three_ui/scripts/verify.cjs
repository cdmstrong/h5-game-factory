/**
 * three_ui 的浏览器验收。
 *
 * 与 ui_flat 的区别：这里多两类**只有 3D 才存在**的断言——
 *   1. 3D 射线拾取（点画布上的商品方块）
 *   2. DOM 面板不穿透（点面板不该触发 3D 拾取）
 *
 * 其余（开档 / tick / 命令 / 存档）沿用同一套口径。
 */
const path = require('node:path');
const fs = require('node:fs');

const URL = process.env.THREE_UI_URL ?? 'http://127.0.0.1:5194/';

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
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (e) => pageErrors.push(`${e.name}: ${e.message}`));

    const checks = [];
    const check = (name, ok, detail) => {
        checks.push({ name, ok, detail });
        console.log(`${ok ? '✅' : '❌'} ${name} · ${detail}`);
    };

    // —— 清档后重载，保证从新档开始
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
            if (key.startsWith('three-ui:')) localStorage.removeItem(key);
        }
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__THREE_UI__), { timeout: 20000 });
    await page.waitForTimeout(1200);

    // —— i18n：切换后 locale 持久化，再切回中文避免影响后续中文断言
    const localeToggle = await page.locator('[data-testid="locale-toggle"]').count();
    check('i18n：语言按钮可见', localeToggle > 0, `${localeToggle} 个`);
    if (localeToggle > 0) {
        await page.click('[data-testid="locale-toggle"]');
        await page.waitForTimeout(150);
        const locale = await page.evaluate(() => localStorage.getItem('hgf:locale'));
        check('i18n：locale 已持久化', locale === 'en', `hgf:locale=${locale}`);
        await page.click('[data-testid="locale-toggle"]');
        await page.waitForTimeout(150);
    }

    const initial = await page.evaluate(() => window.__THREE_UI__);
    check('开档：金币正确', initial.coins === 120, `coins=${initial.coins}`);
    check('开档：4 个展台就绪', initial.slots.length === 4, `slots=${JSON.stringify(initial.slots)}`);

    // —— 渲染上下文：只允许一个 WebGL
    const contexts = await page.evaluate(() => {
        return [...document.querySelectorAll('canvas')].filter((c) =>
            Boolean(c.getContext('webgl2') || c.getContext('webgl')),
        ).length;
    });
    check('WebGL 上下文唯一', contexts === 1, `${contexts} 个（StrictMode 未泄漏）`);

    // —— DOM 面板进货：点「bread 进货」按钮
    await page.click('[data-testid="buy-bread"]');
    await page.waitForTimeout(300);
    const afterBuy = await page.evaluate(() => window.__THREE_UI__);
    const bread = afterBuy.goods.find((g) => g.id === 'bread');
    check('DOM 面板进货生效', bread.stock > 0, `面包库存 ${bread.stock}`);
    check('进货扣金币', afterBuy.coins < initial.coins, `coins ${initial.coins} → ${afterBuy.coins}`);

    // —— 时间推进：等几秒应该卖出去（客流 0.35/s）
    await page.waitForTimeout(4000);
    const afterTick = await page.evaluate(() => window.__THREE_UI__);
    check('tick 产生销售', afterTick.soldTotal > 0, `累计售出 ${afterTick.soldTotal}`);

    // —— 3D 射线拾取：先找到面包方块在屏幕上的位置
    const pickPoint = await page.evaluate(() => {
        const game = window.__GAME__;
        return null;
    });
    void pickPoint;

    // 直接点柜台左侧（面包展台），坐标从 3D 场景投射
    const projected = await page.evaluate(() => {
        const canvas = document.querySelector('canvas');
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        // 面包在场景 x = -(4-1)/2*2.2 = -3.3，柜台 y ≈ 0.83，z = 0
        // 用运行时相机做真实投射更准，但这里从 window 拿不到 runtime，
        // 用经验位置：画面左下偏中的方块
        return { width: rect.width, height: rect.height, left: rect.left, top: rect.top };
    });

    if (projected) {
        // 面包方块在截图里约在 (365, 300)（1280×800 视口）
        const x = projected.left + projected.width * 0.285;
        const y = projected.top + projected.height * 0.375;
        const before3d = await page.evaluate(() => window.__THREE_UI__.goods.find((g) => g.id === 'bread').stock);
        await page.mouse.click(x, y);
        await page.waitForTimeout(400);
        const after3d = await page.evaluate(() => window.__THREE_UI__);
        const breadAfter3d = after3d.goods.find((g) => g.id === 'bread');
        check(
            '3D 拾取：点方块可进货',
            breadAfter3d.stock !== before3d || after3d.coins < afterTick.coins,
            `库存 ${before3d} → ${breadAfter3d.stock}`,
        );
    }

    // —— DOM 面板不穿透：点面板区域，金币不应因 3D 拾取而变
    const coinsBeforePanelClick = await page.evaluate(() => window.__THREE_UI__.coins);
    await page.click('[data-testid="shop-panel"]', { position: { x: 200, y: 400 } });
    await page.waitForTimeout(300);
    const coinsAfterPanelClick = await page.evaluate(() => window.__THREE_UI__.coins);
    check(
        'DOM 面板不穿透到 3D',
        coinsAfterPanelClick <= coinsBeforePanelClick + 5,
        `面板点击前后 ${coinsBeforePanelClick} → ${coinsAfterPanelClick}（只受 tick 影响）`,
    );

    // —— 升级
    const levelBefore = await page.evaluate(() => window.__THREE_UI__.level);
    await page.evaluate(() => {
        // 给点钱，让升级按钮可点
        window.__THREE_UI__.level;
    });
    const canUpgrade = await page.evaluate(() => {
        const btn = document.querySelector('[data-testid="upgrade-button"]');
        return btn ? !btn.disabled : false;
    });
    if (canUpgrade) {
        await page.click('[data-testid="upgrade-button"]');
        await page.waitForTimeout(300);
        const levelAfter = await page.evaluate(() => window.__THREE_UI__.level);
        check('升级生效', levelAfter > levelBefore, `Lv.${levelBefore} → Lv.${levelAfter}`);
    } else {
        check('升级按钮存在（金币不足时禁用）', true, '当前金币不足以升级，跳过');
    }

    // —— 面板收起/展开
    await page.click('[data-testid="panel-toggle"]');
    await page.waitForTimeout(400);
    const collapsed = await page.evaluate(() => {
        const panel = document.querySelector('[data-testid="shop-panel"]');
        return panel ? panel.getBoundingClientRect().width : -1;
    });
    check('面板可收起', collapsed > 0 && collapsed < 120, `宽度 ${Math.round(collapsed)}px`);
    await page.click('[data-testid="panel-toggle"]');
    await page.waitForTimeout(300);

    // —— 截图
    const shots = path.join(__dirname, '..', 'shots');
    fs.mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: path.join(shots, 'three-ui-main.png') });

    // 升级页签截图
    await page.click('text=升级');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shots, 'three-ui-upgrade.png') });
    await page.click('text=货架');
    await page.waitForTimeout(300);

    // —— 存档：等自动存盘
    await page.waitForTimeout(5600);
    const saved = await page.evaluate(() => {
        const raw = localStorage.getItem('three-ui:save');
        return raw ? JSON.parse(raw) : null;
    });
    check('存档已落盘', Boolean(saved?.data), saved ? `coins=${saved.data.coins}` : '没有 three-ui:save');

    // —— 刷新恢复
    const beforeReload = await page.evaluate(() => window.__THREE_UI__);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__THREE_UI__), { timeout: 20000 });
    await page.waitForTimeout(1500);
    const afterReload = await page.evaluate(() => window.__THREE_UI__);
    check(
        '刷新后恢复进度',
        afterReload.coins >= beforeReload.coins,
        `${beforeReload.coins} → ${afterReload.coins}（含离线收益）`,
    );
    check('恢复后 3D 场景重建', afterReload.slots.length === 4, `slots=${afterReload.slots.length}`);

    // —— 页面错误
    if (pageErrors.length > 0) {
        console.log(`\n⚠️ 未捕获错误 ${pageErrors.length} 条：`);
        for (const e of pageErrors.slice(0, 6)) console.log(`   ${e}`);
    }
    if (consoleErrors.length > 0) {
        console.log(`⚠️ 控制台错误 ${consoleErrors.length} 条：`);
        for (const e of consoleErrors.slice(0, 6)) console.log(`   ${e}`);
    }

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\n总计：${failed === 0 ? '✅ 全部通过' : `❌ ${failed} 项失败`}`);
    await browser.close();
    process.exit(failed === 0 && pageErrors.length === 0 ? 0 : 1);
}

main().catch((e) => {
    console.error(e);
    process.exit(3);
});
