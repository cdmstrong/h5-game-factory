/**
 * text_idle / 市长养成日记 的浏览器验收。
 * 形态 5：纯 DOM，无引擎。验证口径与其它模板一致。
 */
const path = require('node:path');
const fs = require('node:fs');

const URL = process.env.MAYOR_URL ?? 'http://127.0.0.1:5196/';

async function main() {
    const { chromium } = require('playwright');
    let browser;
    try { browser = await chromium.launch({ headless: true, channel: 'chrome' }); }
    catch { browser = await chromium.launch({ headless: true }); }

    const page = await browser.newPage({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    const checks = [];
    const check = (name, ok, detail) => {
        checks.push({ name, ok });
        console.log(`${ok ? '✅' : '❌'} ${name} · ${detail}`);
    };

    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="policy-list"]', { timeout: 20000 });
    await page.waitForTimeout(800);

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

    // —— 开档
    const initial = await page.evaluate(() => ({
        coins: document.querySelector('[data-testid="policy-list"]') !== null,
        header: document.body.textContent.includes('市长养成日记'),
    }));
    check('开档：界面就绪', initial.coins && initial.header, '标题 + 政策列表可见');

    // —— 引擎依赖为零：不应有任何 canvas
    const canvases = await page.evaluate(() => document.querySelectorAll('canvas').length);
    check('形态 5：零 canvas', canvases === 0, `${canvases} 个`);

    // —— 施政：点「减税惠民」
    const coinsBefore = await readCoins(page);
    await page.click('[data-testid="policy-tax_cut"]', { force: true });
    await page.waitForTimeout(300);
    const row = await page.evaluate(() => {
        const el = document.querySelector('[data-testid="policy-tax_cut"]');
        return { active: el?.className.includes('border-hall-accent'), text: el?.textContent };
    });
    check('施政：减税已实施', row.active === true, '卡片高亮激活态');

    // —— 时间推进：等一个月（4 秒）
    await page.waitForTimeout(4500);
    const coinsAfter = await readCoins(page);
    check('tick：财政变化', coinsAfter !== coinsBefore, `财政 ${coinsBefore} → ${coinsAfter} 万`);

    // —— 日记在写
    const diaryCount = await page.evaluate(() => document.querySelectorAll('[data-testid="diary"] .paper > div').length);
    check('日记：有月报', diaryCount >= 2, `${diaryCount} 条记录`);

    // —— 撤销（等快照把 active=true 传回组件，避免第二次点击仍被判为 enact）
    await page.waitForTimeout(600);
    await page.click('[data-testid="policy-tax_cut"]', { force: true });
    await page.waitForTimeout(400);
    const afterRepeal = await page.evaluate(
        () => !document.querySelector('[data-testid="policy-tax_cut"]')?.className.includes('border-hall-accent'),
    );
    check('施政：可撤销', afterRepeal === true, '激活态消失');

    // —— 截图
    const shots = path.join(__dirname, '..', 'shots');
    fs.mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: path.join(shots, 'mayor-main.png') });

    // —— 存档：等自动存盘 → 刷新恢复
    await page.waitForTimeout(4500);
    const saved = await page.evaluate(() => {
        const raw = localStorage.getItem('mayor:save');
        return raw ? JSON.parse(raw) : null;
    });
    check('存档：已落盘', Boolean(saved?.data), saved ? `coins=${saved.data.coins} 月=${saved.data.elapsedMonths}` : '无存档');

    const coinsBeforeReload = await readCoins(page);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="policy-list"]', { timeout: 20000 });
    await page.waitForTimeout(1000);
    const coinsAfterReload = await readCoins(page);
    check('刷新：恢复进度', coinsAfterReload >= coinsBeforeReload - 20, `${coinsBeforeReload} → ${coinsAfterReload} 万（含离线结算）`);

    if (errors.length) {
        console.log(`⚠️ 页面错误 ${errors.length} 条`);
        for (const e of errors.slice(0, 5)) console.log(`   ${e}`);
    }

    const failed = checks.filter((c) => !c.ok).length;
    console.log(`\n总计：${failed === 0 ? '✅ 全部通过' : `❌ ${failed} 项失败`}`);
    await browser.close();
    process.exit(failed === 0 ? 0 : 1);
}

async function readCoins(page) {
    const text = await page.evaluate(() => document.body.textContent);
    const match = text.match(/财政\s*([\d\-]+)\s*万/);
    return match ? Number(match[1]) : -1;
}

main().catch((e) => { console.error(e); process.exit(3); });
