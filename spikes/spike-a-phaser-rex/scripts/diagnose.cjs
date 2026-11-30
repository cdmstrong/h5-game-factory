/**
 * 布局诊断：把 Phaser 的真实运行时状态倒出来，定位"看着对、画出来不对"的原因。
 *
 * 只看三样东西：
 *   1. scale manager 的尺寸链（design → canvas CSS → canvas 像素）
 *   2. camera 的 zoom / scroll
 *   3. 每个显示对象的实际 bounds
 */
const path = require('node:path');

async function main() {
    const url = process.argv[2] ?? 'http://127.0.0.1:5191/';
    const { chromium } = require('playwright');

    let browser;
    try {
        browser = await chromium.launch({ headless: true, channel: 'chrome' });
    } catch {
        browser = await chromium.launch({ headless: true });
    }

    // 用 DPR=1，排除 deviceScaleFactor 的干扰
    const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__SPIKE_A__), { timeout: 20000 });

    const dump = await page.evaluate(() => {
        const game = window.__GAME__;
        const canvas = document.querySelector('#game canvas');
        const rect = canvas.getBoundingClientRect();
        const scene = game.scene.getScene('ProbeScene');
        const cam = scene.cameras.main;

        const objects = scene.children.list.map((obj) => {
            const b = typeof obj.getBounds === 'function' ? obj.getBounds() : null;
            return {
                type: obj.type,
                name: obj.name || '',
                x: Math.round(obj.x),
                y: Math.round(obj.y),
                w: Math.round(obj.width ?? 0),
                h: Math.round(obj.height ?? 0),
                originX: obj.originX,
                originY: obj.originY,
                bounds: b ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } : null,
                text: typeof obj.text === 'string' ? obj.text.slice(0, 24) : undefined,
            };
        });

        return {
            window: { innerWidth: window.innerWidth, innerHeight: window.innerHeight, dpr: window.devicePixelRatio },
            canvas: {
                cssW: Math.round(rect.width),
                cssH: Math.round(rect.height),
                left: Math.round(rect.left),
                top: Math.round(rect.top),
                pixelW: canvas.width,
                pixelH: canvas.height,
            },
            scale: {
                width: game.scale.width,
                height: game.scale.height,
                gameSize: { w: game.scale.gameSize.width, h: game.scale.gameSize.height },
                baseSize: { w: game.scale.baseSize.width, h: game.scale.baseSize.height },
                displaySize: { w: game.scale.displaySize.width, h: game.scale.displaySize.height },
                zoom: game.scale.zoom,
                mode: game.scale.scaleMode,
            },
            camera: { zoom: cam.zoom, scrollX: cam.scrollX, scrollY: cam.scrollY, w: cam.width, h: cam.height },
            objectCount: objects.length,
            objects,
        };
    });

    console.log(JSON.stringify(dump, null, 2));
    await browser.close();
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
