/**
 * Spike D2 浏览器验收：Babylon 能不能当 HGF 的第三个渲染后端。
 *
 * 与 spike-b 的 verify 同一套骨架（Playwright + 探针 + 退出码），
 * 断言覆盖 docs/11-Babylon融合方案.md §3 的 9 项。
 */
const BASE = process.env.SPIKE_D2_URL ?? 'http://127.0.0.1:5382/';

async function openBrowser(chromium) {
    try {
        return await chromium.launch({ headless: true, channel: 'chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    } catch {
        return await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    }
}

async function probeDetail(page, name) {
    return page.evaluate((n) => {
        const p = window.__SPIKE_D2__?.probes?.find((x) => x.name === n);
        return p?.detail ?? '';
    }, name);
}

async function main() {
    const { chromium } = require('playwright');
    const browser = await openBrowser(chromium);
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });

    const errors = [];
    page.on('pageerror', (e) => errors.push(`${e.name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console] ${m.text()}`); });

    const checks = [];
    const check = (name, ok, detail) => {
        checks.push({ name, ok, detail });
        console.log(`${ok ? '✅' : '❌'} ${name} · ${detail}`);
    };

    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SPIKE_D2__), { timeout: 20000 });
    await page.waitForTimeout(900);

    // —— 1. Engine 初始化 / canvas 唯一
    const canvases = await page.evaluate(() => document.querySelectorAll('[data-testid="babylon-host"] canvas').length);
    check('Engine 初始化 · 容器内 canvas', canvases === 1, `${canvases} 个`);

    // —— 2. 单 render loop
    const frames = await probeDetail(page, 'render loop 在跑');
    check('单 render loop 在跑', /frameCount=\d+/.test(frames), frames || '无 frameCount 探针');

    // —— 3. resize
    await page.setViewportSize({ width: 1024, height: 640 });
    await page.waitForTimeout(500);
    const resized = await probeDetail(page, 'resize 后尺寸同步');
    check('resize 后尺寸同步', Boolean(resized), resized || 'resize 探针未触发');

    // —— 4. dispose 后无残留（连续挂卸 5 次）
    const remount = await page.evaluate(() => window.__SPIKE_D2_CTRL__.remount(5));
    check(
        'dispose 后无残留（5 次挂卸）',
        remount.canvases === 1 && remount.texturesAfter <= remount.texturesBefore + 2,
        `canvas=${remount.canvases} · textures ${remount.texturesBefore}→${remount.texturesAfter}`,
    );

    // —— 5. 拾取：点击投影坐标，canvas 上的 pointerup 触发 scene.pick
    await page.waitForTimeout(300);
    const pick = await page.evaluate(() => window.__SPIKE_D2_CTRL__.pickAt());
    if (!pick) {
        check('scene.pick 命中命名 mesh', false, '拿不到投影坐标');
    } else {
        await page.mouse.click(pick.x, pick.y);
        await page.waitForTimeout(200);
        const picked = await probeDetail(page, 'scene.pick 命中');
        check('scene.pick 命中命名 mesh', /pickable-box/.test(picked), picked || `点 (${Math.round(pick.x)},${Math.round(pick.y)}) 未命中`);
    }

    // —— 6. 投影与 DOM 对齐：投影点在视口内
    check(
        'Vector3.Project 坐标在视口内',
        Boolean(pick) && pick.x > 0 && pick.x < 1024 && pick.y > 0 && pick.y < 640,
        pick ? `(${Math.round(pick.x)}, ${Math.round(pick.y)})` : '无',
    );

    // —— 7. thinInstances
    const instanced = await probeDetail(page, 'thinInstances 建立');
    check('thinInstances + 实例颜色', /200/.test(instanced), instanced || '无探针');

    // —— 8. 统计可读
    const stats = await probeDetail(page, '统计可读');
    check('fps / meshes / textures 可读', /fps=/.test(stats), stats || '无统计');

    // —— DOM 覆盖层按钮：点击不穿透、可用
    await page.click('[data-testid="buy-button"]');
    await page.click('[data-testid="buy-button"]');
    const overlayText = await page.textContent('[data-testid="overlay-label"]');
    check('DOM 覆盖层按钮可用', /coins 12/.test(overlayText ?? ''), overlayText?.trim() ?? '');

    // —— 9. 页面内 canvas 唯一（HMR 在 dev 下靠 hot.dispose，这里验运行期）
    const engineCount = await page.evaluate(() => document.querySelectorAll('canvas').length);
    check('页面内 canvas 总数唯一', engineCount === 1, `${engineCount} 个`);

    // —— 错误面
    // favicon 404 是 spike 的壳没放图标，不算渲染问题
    const realErrors = errors.filter((e) => !/favicon/i.test(e) && !/404 \(Not Found\)/.test(e));
    check('无页面错误', realErrors.length === 0, realErrors.slice(0, 3).join(' | ') || '无');

    await browser.close();

    const failed = checks.filter((c) => !c.ok);
    console.log(`\n${checks.length - failed.length}/${checks.length} 通过`);
    if (failed.length > 0) {
        console.log(`❌ ${failed.length} 项失败`);
        process.exit(1);
    }
    console.log('✅ 全部通过');
}

main().catch((error) => {
    console.error(error);
    process.exit(3);
});
