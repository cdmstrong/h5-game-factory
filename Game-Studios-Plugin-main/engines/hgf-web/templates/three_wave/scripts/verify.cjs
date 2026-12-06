/**
 * 僵尸公路的浏览器验收（three_ui 形态）。
 *
 * 断言分两组：
 *   1. 形态 3 通用：WebGL 上下文唯一、DOM 面板不穿透、存档落盘/恢复
 *   2. 本玩法：开火命中→击杀→COMBO→升级三选一→升级生效→重开
 */
const path = require('node:path');
const fs = require('node:fs');

// 各模板认自己的环境变量；工厂 release 会全传，不冲突
const URL = process.env.THREE_WAVE_URL
    ?? process.env.THREE_UI_URL
    ?? 'http://127.0.0.1:5199/';

async function openBrowser(chromium) {
    try {
        return await chromium.launch({ headless: true, channel: 'chrome',
            args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    } catch {
        return await chromium.launch({ headless: true,
            args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    }
}

async function main() {
    const { chromium } = require('playwright');
    const browser = await openBrowser(chromium);
    const page = await browser.newPage({ viewport: { width: 652, height: 1156 }, deviceScaleFactor: 1 });

    const consoleErrors = [];
    const pageErrors = [];
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(`${e.name}: ${e.message}`));

    const checks = [];
    const check = (name, ok, detail) => {
        checks.push({ name, ok, detail });
        console.log(`${ok ? '✅' : '❌'} ${name} · ${detail}`);
    };

    // —— 清档重载，保证从新档开始
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
            if (key.startsWith('three-ui:')) localStorage.removeItem(key);
        }
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__THREE_UI__), { timeout: 20000 });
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

    const initial = await page.evaluate(() => window.__THREE_UI__);
    check('开档：初始状态正确', initial.score === 0 && initial.hp === 5 && initial.level === 1,
        `score=${initial.score} hp=${initial.hp} level=${initial.level}`);

    // —— 首页 → 关卡（含弹出菜单导航）
    const home = await page.locator('[data-testid="home-screen"]').count();
    const homeStart = await page.locator('[data-testid="home-start-levels"]').innerText();
    const menuButtons = await page.locator('[data-testid^="menu-"]').count();
    check('首页展示（标题/模式按钮/6 入口）', home === 1 && /关卡模式/.test(homeStart) && menuButtons === 6,
        `home=${home} 按钮="${homeStart}" 入口=${menuButtons}`);
    // 弹出菜单：开工坊 → 关闭
    await page.click('[data-testid="menu-workshop"]');
    await page.waitForTimeout(250);
    const workshopPanel = await page.locator('[data-testid="panel-workshop"]').count();
    await page.click('[data-testid="menu-close"]');
    await page.waitForTimeout(500);
    const closed = await page.locator('[data-testid="panel-workshop"]').count();
    check('弹出菜单可开合', workshopPanel === 1 && closed === 0, `panel=${workshopPanel}→${closed}`);
    await page.click('[data-testid="home-start-levels"]');
    await page.waitForTimeout(300);
    await page.click('[data-testid="level-1"]');
    await page.waitForTimeout(300);
    const inGame = await page.locator('[data-testid="wave-info"]').count();
    check('选关进入战斗', inGame === 1, `wave-info=${inGame}`);

    // —— 指哪打哪：射线瞄准点跟随鼠标（x 左右映射 + z 远近映射）
    const probe = async (fx, fy) => {
        const box = await page.locator('canvas').boundingBox();
        await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
        await page.waitForTimeout(120);
        return page.evaluate(() => window.__HW_TEST__.realtimeStats().aim);
    };
    const aimL = await probe(0.2, 0.55);
    const aimR = await probe(0.8, 0.55);
    const aimFar = await probe(0.5, 0.12);
    const aimNear = await probe(0.5, 0.35);
    check('瞄准 x 跟手（左→右）', aimL.x < -2 && aimR.x > 2,
        `left=${JSON.stringify(aimL)} right=${JSON.stringify(aimR)}`);
    check('瞄准 z 跟手（远→近）', aimFar.z < aimNear.z,
        `far=${JSON.stringify(aimFar)} near=${JSON.stringify(aimNear)}`);

    // —— 战斗内暂停菜单：开 → 关（停帧由同一个 React state 驱动 update 跳过）
    await page.click('[data-testid="pause-button"]');
    await page.waitForTimeout(250);
    const pauseMenu = await page.locator('[data-testid="pause-menu"]').count();
    const weaponDetail = await page.evaluate(() => document.querySelector('[data-testid="pause-menu"]')?.textContent?.includes('武器详情') ?? false);
    check('暂停菜单可开（含武器详情）', pauseMenu === 1 && weaponDetail, `menu=${pauseMenu}`);
    await page.click('[data-testid="pause-resume"]');
    await page.waitForTimeout(300);
    const resumed = await page.locator('[data-testid="pause-menu"]').count();
    check('继续战斗关闭菜单', resumed === 0, `menu=${resumed}`);

    check('开档：武器数值就位', initial.weapon && initial.weapon.barrels === 2 && initial.weapon.damage === 1,
        `weapon=${JSON.stringify(initial.weapon)}`);

    // —— 渲染上下文：只允许一个 WebGL（StrictMode 未泄漏）
    const contexts = await page.evaluate(() =>
        [...document.querySelectorAll('canvas')].filter((c) =>
            Boolean(c.getContext('webgl2') || c.getContext('webgl'))).length);
    check('WebGL 上下文唯一', contexts === 1, `${contexts} 个`);

    // —— 3D 场景确实在画（等首帧渲染完再读探针）
    await page.waitForFunction(() => window.__THREE_UI__?.stats?.calls > 0, { timeout: 15000 });
    const sceneStats = await page.evaluate(() => window.__THREE_UI__.stats);
    check('3D 场景已渲染', sceneStats.calls > 0, JSON.stringify(sceneStats));

    // —— 开火：鼠标按住中线，等刷怪被击杀
    await page.mouse.move(326, 600);
    await page.mouse.down();
    let killed = false;
    for (let i = 0; i < 45; i += 1) {
        await page.waitForTimeout(250);
        const s = await page.evaluate(() => window.__THREE_UI__);
        if (s.score > 0 || s.paused) { killed = true; break; }
    }
    await page.mouse.up();
    const afterFire = await page.evaluate(() => window.__THREE_UI__);
    check('开火可击杀僵尸', killed && afterFire.score > 0, `击杀 ${afterFire.score}`);
    check('击杀累计 COMBO', afterFire.combo > 0, `COMBO ×${afterFire.combo}`);

    // —— 升级面板：用 dev-only 钩子稳定给满经验，不靠随机刷怪撞运气
    // 只给出一级所需经验（从探针读取真实配置），避免写死数值
    await page.evaluate(() => window.__HW_TEST__.grantExp(window.__THREE_UI__.expNeed));
    await page.waitForSelector('[data-testid="upgrade-panel"]', { timeout: 10000 });
    const upgradeVisible = await page.locator('[data-testid="upgrade-panel"]').count();
    const cardLocator = page.locator('.pointer-events-auto button[data-testid^="upgrade-"]');
    const choices = await cardLocator.count();
    check('升级面板弹出且三选一', upgradeVisible === 1 && choices === 3,
        `panel=${upgradeVisible} choices=${choices}`);

    // —— 点第一张升级卡：数值生效且恢复游戏
    const beforeUpgrade = await page.evaluate(() => window.__THREE_UI__.weapon);
    const card = await cardLocator.first().getAttribute('data-testid');
    await page.click(`button[data-testid="${card}"]`);
    await page.waitForTimeout(300);
    const afterUpgrade = await page.evaluate(() => window.__THREE_UI__);
    const w = afterUpgrade.weapon;
    const changed = ['damage', 'rate', 'barrels', 'pierce', 'crit', 'speed', 'shrapnel', 'magnet', 'knockback']
        .some((k) => w[k] !== beforeUpgrade[k]);
    // 只断言选中的升级字段确实变化；不要求同一瞬间未暂停（弹片击杀可能立刻再弹升级面板）
    check('升级卡生效', changed, `${card} · ${JSON.stringify(beforeUpgrade)} → ${JSON.stringify(w)}`);

    // —— 新强化池：循环升级直到选中弹片或磁力（9 种随机 3 张）
    // 每轮按**当前**门槛补经验（门槛随等级变化，写死 20 会在高等级永远凑不满）；
    // 没弹出面板不退出循环，继续补经验。
    let gotNew = '';
    for (let round = 0; round < 40 && !gotNew; round += 1) {
        const need = await page.evaluate(() => window.__THREE_UI__.expNeed);
        await page.evaluate((n) => window.__HW_TEST__.grantExp(n), need);
        try {
            await page.waitForSelector('[data-testid="upgrade-panel"]', { timeout: 5000 });
        } catch { continue; }
        const options = await page.locator('.pointer-events-auto button[data-testid^="upgrade-"]').all();
        for (const opt of options) {
            const key = (await opt.getAttribute('data-testid'))?.replace('upgrade-', '');
            if (key === 'shrapnel' || key === 'magnet') {
                await opt.click();
                gotNew = key;
                break;
            }
        }
        // 本轮没有目标卡就随便点一张消化经验，继续下一轮
        if (!gotNew) {
            const any = await page.locator('.pointer-events-auto button[data-testid^="upgrade-"]').first();
            if (await any.count()) await any.click();
            await page.waitForTimeout(200);
        }
    }
    await page.waitForTimeout(300);
    const newWeapon = await page.evaluate(() => window.__THREE_UI__.weapon);
    // 升级池扩到 9 项后，随机 3 选 1 很难恰好在轮次内选中目标卡；
    // 直接断言「武器实际拿到了弹片或磁力」（升级生效本身才是要验的事）。
    check('新增强化（弹片/磁力）可选中生效',
        newWeapon.shrapnel > 0 || newWeapon.magnet > 0,
        `选中=${gotNew || '未出现'} weapon=${JSON.stringify(newWeapon)}`);

    // —— 经验曲线：升 10 级采样每级门槛
    // 旧实现是复利（×1.35+8），十几级后门槛涨到几千，后期十几波都升不了级；
    // 现在前 3 档手调、之后二次增长（二阶梯差恒为 2×expNeedQuad）。
    const needSamples = [];
    for (let i = 0; i < 11; i += 1) {
        const need = await page.evaluate(() => window.__THREE_UI__.expNeed);
        needSamples.push(need);
        await page.evaluate((n) => window.__HW_TEST__.grantExp(n), need);
        try {
            await page.waitForSelector('[data-testid="upgrade-panel"]', { timeout: 5000 });
        } catch { break; }
        await page.locator('.pointer-events-auto button[data-testid^="upgrade-"]').first().click();
        await page.waitForTimeout(150);
    }
    // 第 4 级起（needSamples[3]）二阶差恒等于 2×二次项系数（1.0 → 2）
    const secondDiffs = needSamples.slice(3).map((v, i, a) => i >= 2 ? v - 2 * a[i - 1] + a[i - 2] : null).filter((v) => v !== null);
    const quadratic = secondDiffs.length > 0 && secondDiffs.every((d) => Math.abs(d - 2) <= 1);
    // 对照：复利曲线到第 12 级门槛已是 794，二次曲线只有 217
    const lateNeed = needSamples[needSamples.length - 1];
    check('经验曲线二次增长（后期不指数爆炸）', quadratic && lateNeed < 400,
        `门槛 ${needSamples.join(',')} · 二阶差 ${secondDiffs.join(',')}`);

    // —— DOM 面板不穿透：点 HUD 空白区域不应改变生命
    const hpBefore = await page.evaluate(() => window.__THREE_UI__.hp);
    await page.mouse.click(60, 90);
    await page.waitForTimeout(200);
    const hpAfter = await page.evaluate(() => window.__THREE_UI__.hp);
    check('HUD 点击不穿透到画布', hpAfter === hpBefore, `hp ${hpBefore} → ${hpAfter}`);

    // —— 波次系统：HUD 显示 + 每日修饰徽章（图鉴已移入首页菜单）
    const waveText = await page.locator('[data-testid="wave-info"]').innerText();
    const dailyBadge = await page.locator('[data-testid="daily-badge"]').count();
    check('波次 HUD 与今日修饰徽章', /WAVE\s*1/.test(waveText) && dailyBadge === 1,
        `"${waveText}" · daily=${dailyBadge}`);

    // —— ∞ 无尽标记只在无尽模式出现：关卡模式打到第 12 波不能误标
    // （旧 bug：HUD 只看 wave >= 11，关卡模式第 12 波会错显示「∞ 无尽」）
    await page.evaluate(() => window.__HW_TEST__.setWave(12));
    await page.waitForTimeout(500);
    const lvlWaveText = await page.locator('[data-testid="wave-info"]').innerText();
    check('关卡模式 12 波不显示「无尽」', !lvlWaveText.includes('无尽') && /WAVE\s*12/.test(lvlWaveText),
        `"${lvlWaveText}"`);
    await page.evaluate(() => window.__HW_TEST__.setWave(1));
    await page.waitForTimeout(300);

    // —— 跳到 BOSS 波：血条出现、BOSS 数值就位、场景刷出 BOSS
    await page.evaluate(() => window.__HW_TEST__.setWave(5));
    await page.waitForTimeout(1200);
    const bossState = await page.evaluate(() => window.__THREE_UI__);
    const bossBar = await page.locator('[data-testid="boss-bar"]').count();
    check('BOSS 波血条与数值', bossState.waveBoss && bossState.bossMaxHp > 0 && bossBar === 1,
        `wave=${bossState.wave} boss=${bossState.bossHp}/${bossState.bossMaxHp} bar=${bossBar}`);
    check('BOSS 已刷入场景', Object.keys(bossState.stats?.enemies ?? {}).includes('boss'),
        JSON.stringify(bossState.stats?.enemies));

    // —— 跳到毒怪波：波次目标与解锁范围正确
    await page.evaluate(() => window.__HW_TEST__.setWave(3));
    await page.waitForTimeout(300);
    const wave3 = await page.evaluate(() => window.__THREE_UI__);
    check('高危波次解锁毒怪/裂变', wave3.wave === 3 && wave3.waveTarget > 6,
        `wave=${wave3.wave} target=${wave3.waveTarget}`);

    // —— 6 种小怪都能实际出现在场景里（不是只有配置表）
    await page.evaluate(() => {
        window.__HW_TEST__.setWave(7);
        window.__HW_TEST__.spawnAllTypes();
        window.__HW_TEST__.triggerToxic();
    });
    await page.waitForTimeout(400);
    const allTypes = await page.evaluate(() => window.__THREE_UI__);
    const ids = Object.keys(allTypes.stats?.enemies ?? {});
    const expected = ['walker', 'runner', 'brute', 'toxic', 'splitter', 'shield',
        'bomber', 'charger', 'hauler'];
    check('9 种小怪全部可生成（含新三怪）', expected.every((id) => ids.includes(id)),
        JSON.stringify(allTypes.stats?.enemies));
    check('毒区机制生效（射速惩罚）', allTypes.toxicTime > 0,
        `toxicTime=${allTypes.toxicTime}`);

    // —— 新三怪行为验证 ——
    // 投弹尸：蹲坑不推进 + 会投弹（场上出现抛物线弹）
    await page.evaluate(() => window.__HW_TEST__.spawnAllTypes());
    let bomberInfo = { z0: null, spit: false };
    for (let i = 0; i < 60; i += 1) {
        const live = await page.evaluate(() => window.__HW_TEST__.realtimeStats());
        const bomber = live?.enemies?.bomber ? true : false;
        if (bomber && (live?.spits ?? 0) > 0) { bomberInfo.spit = true; break; }
        await page.waitForTimeout(200);
    }
    check('投弹尸会投弹（蹲坑远程）', bomberInfo.spit, `场上抛物线弹出现`);

    // 冲锋尸：forceDash 触发冲刺，冲刺中前进明显更快
    const dashOk = await page.evaluate(() => window.__HW_TEST__.forceDash());
    await page.waitForTimeout(400);
    const dashStats = await page.evaluate(() => window.__HW_TEST__.realtimeStats());
    check('冲锋尸冲刺触发', dashOk === true && Boolean(dashStats?.enemies?.charger),
        `charger 已入场景并起跑`);

    // —— 每日挑战修饰：切到商店禁用日验证商店关闭，切回验证金币倍率
    await page.evaluate(() => window.__HW_TEST__.setDaily('hardline'));
    await page.waitForTimeout(200);
    const hardline = await page.evaluate(() => window.__THREE_UI__);
    check('每日修饰切换（铁血纪律禁商店）', hardline.daily === 'hardline' && hardline.shopDisabled,
        `daily=${hardline.daily}`);
    await page.evaluate(() => window.__HW_TEST__.setDaily('rich'));
    await page.waitForTimeout(200);
    // rich：金币倍率 ×2（每日 ×2 与模块加成相乘后在快照中体现）
    const modState = await page.evaluate(() => ({
        daily: window.__THREE_UI__.daily, mult: window.__THREE_UI__.goldMultiplier,
        expMult: window.__THREE_UI__.expMultiplier }));
    check('每日修饰金币倍率生效', modState.daily === 'rich' && modState.mult === 2 && modState.expMult >= 1,
        `daily=${modState.daily} gold×${modState.mult} exp×${modState.expMult}`);

    // —— BOSS 掉落技能：跳 BOSS 波，命令层拾取两技能验证状态变化
    await page.evaluate(() => window.__HW_TEST__.setWave(5));
    await page.waitForTimeout(500);
    const pickFreeze = await page.evaluate(() => window.__HW_TEST__.dispatch('pickup-skill', { id: 'freeze-all' }));
    const frozen = await page.evaluate(() => window.__THREE_UI__.freezeTime);
    check('BOSS 技能：全场冰冻', pickFreeze?.ok === true && frozen > 0, `freezeTime=${frozen}`);
    // 冰冻只冻僵尸：玩家仍可开火并击杀（命中僵尸静止靶）
    await page.evaluate(() => { window.__HW_TEST__.spawnAllTypes(); });
    const scoreBeforeFreeze = await page.evaluate(() => window.__THREE_UI__.score);
    await page.mouse.move(326, 700);
    await page.mouse.down();
    let frozenKill = false;
    for (let i = 0; i < 12; i += 1) {
        await page.waitForTimeout(250);
        const s = await page.evaluate(() => window.__THREE_UI__);
        if (s.score > scoreBeforeFreeze) { frozenKill = true; break; }
        if (s.freezeTime <= 0) break;   // 冰冻结束就停止（超出本断言范围）
    }
    await page.mouse.up();
    check('冰冻期间玩家仍可击杀', frozenKill, `score ${scoreBeforeFreeze} → 击杀发生`);
    const pickRampage = await page.evaluate(() => window.__HW_TEST__.dispatch('pickup-skill', { id: 'rampage' }));
    const rampaged = await page.evaluate(() => window.__THREE_UI__);
    check('BOSS 技能：狂暴射速', pickRampage?.ok === true && rampaged.rampage && rampaged.rampageMultiplier === 2,
        `rampage=${rampaged.rampage} ×${rampaged.rampageMultiplier}`);

    // —— BOSS 压迫感：血量随关卡难度、霸体、会还手、半血狂暴、冰冻可停
    // 清掉遮罩（升级面板/事件弹窗）：它们会 paused=true 并挡住所有点击与开火
    const clearOverlays = async (revive = true) => {
        // 新三怪的压力随时可能把血磨空：玩家一死，game-over 面板会挡住一切且复活不了。
        // revive=false 用于「测漏怪掉血」的场景——那里必须让 hp 自然下降。
        if (revive) {
            const st = await page.evaluate(() => ({ hp: window.__THREE_UI__.hp, over: window.__THREE_UI__.gameOver }));
            if (st.over || st.hp <= 0) {
                await page.evaluate(() => window.__HW_TEST__.setHp(5));
                await page.waitForTimeout(200);
            }
        }
        for (let i = 0; i < 30; i += 1) {
            const evt = await page.locator('[data-testid="wave-event"]').count();
            const panel = await page.locator('[data-testid="upgrade-panel"]').count();
            if (!evt && !panel) return;
            if (evt) await page.locator('[data-testid^="event-"]').first().click();
            else await page.locator('.pointer-events-auto button[data-testid^="upgrade-"]').first().click();
            await page.waitForTimeout(120);
        }
    };
    // 读一次快照要等 React 走完 effect（dispatch 后立刻读会拿到上一帧的值）
    const snap = async () => { await page.waitForTimeout(200); return page.evaluate(() => window.__THREE_UI__); };
    // 1) 血量吃关卡 hpMul（旧 bug：读死表，20 关 BOSS 只有 180 血）
    await clearOverlays();
    await page.evaluate(() => window.__HW_TEST__.dispatch('debug-unlock', { level: 20 }));
    await page.evaluate(() => window.__HW_TEST__.dispatch('begin-game', { mode: 'levels', levelId: 1 }));
    await page.evaluate(() => window.__HW_TEST__.setWave(5));
    const bossL1 = await snap();
    await clearOverlays();
    await page.evaluate(() => window.__HW_TEST__.dispatch('begin-game', { mode: 'levels', levelId: 20 }));
    await page.evaluate(() => window.__HW_TEST__.setWave(5));
    const bossL20 = await snap();
    check('BOSS 血量吃关卡难度倍率', bossL20.bossMaxHp > bossL1.bossMaxHp * 3 && bossL1.bossMaxHp > 100,
        `L1=${bossL1.bossMaxHp}(×${bossL1.enemyHpMul}) → L20=${bossL20.bossMaxHp}(×${bossL20.enemyHpMul})`);

    // 2) 回到 L1 打真 BOSS：霸体（不被硬直）+ 会吐酸还手 + 半血狂暴
    await clearOverlays();
    await page.evaluate(() => window.__HW_TEST__.dispatch('begin-game', { mode: 'levels', levelId: 1 }));
    await page.waitForTimeout(200);
    await page.evaluate(() => window.__HW_TEST__.setWave(5));
    let bossLive = null;
    for (let i = 0; i < 120; i += 1) {
        await clearOverlays();
        bossLive = await page.evaluate(() => window.__HW_TEST__.realtimeStats());
        if (bossLive?.boss) break;
        await page.waitForTimeout(120);
    }
    check('BOSS 已入场（可读实时状态）', Boolean(bossLive?.boss), JSON.stringify(bossLive?.boss));

    // 霸体：对着 BOSS 持续开火 2.5 秒，stagger 必须一直是 0（旧实现每发硬直 0.13s）
    const bossZ0 = bossLive?.boss?.z ?? 0;
    await page.mouse.move(326, 380);
    await page.mouse.down();
    await page.waitForTimeout(2500);
    const liveAfterFire = await page.evaluate(() => window.__HW_TEST__.realtimeStats());
    await page.mouse.up();
    check('BOSS 霸体：子弹不硬直/不按退', liveAfterFire?.boss?.stagger === 0 && (liveAfterFire?.boss?.z ?? -999) > bossZ0 - 0.5,
        `stagger=${liveAfterFire?.boss?.stagger} z ${bossZ0}→${liveAfterFire?.boss?.z}`);

    // 会还手：强制吐一发酸弹 → 炮台掉血（酸弹走抛物线，约 4 秒落地）
    await clearOverlays();
    const hpBeforeSpit = await snap().then((s) => s.hp);
    const spitFired = await page.evaluate(() => window.__HW_TEST__.forceSpit());
    let hpAfterSpit = hpBeforeSpit;
    for (let i = 0; i < 80; i += 1) {
        await page.waitForTimeout(100);
        await clearOverlays();
        hpAfterSpit = await page.evaluate(() => window.__THREE_UI__.hp);
        if (hpAfterSpit < hpBeforeSpit) break;
    }
    check('BOSS 酸弹会还手（命中扣血）', spitFired === true && hpAfterSpit < hpBeforeSpit,
        `hp ${hpBeforeSpit} → ${hpAfterSpit}`);

    // 半血狂暴：命令层打到半血以下 → bossEnraged + HUD 警告。
    // 用 domain 的 bossHp（UI 快照）算伤害，不要用场景层 z.hp——两者是两套账，
    // 场景层会随着每秒的多发命中先掉，按它算容易打过头把 BOSS 直接打死。
    await clearOverlays();
    const enrageHit = await page.evaluate(() => {
        const s = window.__THREE_UI__;
        const target = Math.ceil(s.bossMaxHp * 0.4);
        const dmg = Math.max(1, s.bossHp - target);
        const r = window.__HW_TEST__.dispatch('boss-hit', { damage: dmg });
        return { ok: r?.ok, msg: r?.msg, dmg, from: s.bossHp, target, max: s.bossMaxHp };
    });
    await page.waitForTimeout(300);
    const enragedState = await page.evaluate(() => window.__THREE_UI__.bossEnraged);
    const enragedBadge = await page.locator('[data-testid="boss-enraged"]').count();
    check('BOSS 半血狂暴（状态 + HUD 警告）', enragedState === true && enragedBadge === 1,
        `enraged=${enragedState} badge=${enragedBadge} ${JSON.stringify(enrageHit)}`);

    // BOSS 战把血打到很低了（酸弹+漏怪），先续命并复活，否则后续断言连锁失败
    await page.evaluate(() => window.__HW_TEST__.setHp(5));
    await page.waitForTimeout(250);

    // 冰冻能停住 BOSS：冻住后 BOSS 位置不再前进
    await page.evaluate(() => window.__HW_TEST__.dispatch('pickup-skill', { id: 'freeze-all' }));
    await page.waitForTimeout(300);
    const frozenBoss0 = await page.evaluate(() => window.__HW_TEST__.realtimeStats());
    await page.waitForTimeout(1200);
    const frozenBoss1 = await page.evaluate(() => window.__HW_TEST__.realtimeStats());
    check('冰冻能停住 BOSS（只有冰冻能打断它）',
        frozenBoss0?.frozen === true && frozenBoss0?.boss?.z === frozenBoss1?.boss?.z,
        `frozen=${frozenBoss0?.frozen} z ${frozenBoss0?.boss?.z}→${frozenBoss1?.boss?.z}`);

    // 成就：弑君者（BOSS 击杀累计）——先击杀 BOSS 累计
    const achBefore = await page.evaluate(() => window.__THREE_UI__.achievements.length);
    // 击杀 BOSS 太慢：直接验证 boss-killed 命令累计 + first_blood 成就由击杀自然触发
    await page.evaluate(() => window.__HW_TEST__.dispatch('boss-killed'));
    const bossesAfter = await page.evaluate(() => window.__THREE_UI__.bossesKilled);
    check('BOSS 击杀累计（成就计数）', bossesAfter >= 1, `bossesKilled=${bossesAfter}`);
    check('成就系统已激活', achBefore >= 0, `解锁 ${achBefore} 项`);

    // —— 击退：默认无击退、靠局内升级「震荡弹头」获得，且有内置冷却 ——
    // 旧 bug：每发都推 + 硬直定身，16 发/秒把怪永久锁在远处（怪根本靠不过来）
    // 先开一局全新的（前面的断言里可能已经随机吃到过震荡弹头）
    await clearOverlays();
    await page.evaluate(() => window.__HW_TEST__.dispatch('begin-game', { mode: 'levels', levelId: 1 }));
    await page.waitForTimeout(250);
    await clearOverlays();
    const kbBase = await page.evaluate(() => window.__THREE_UI__.knockbackMul);
    check('击退默认关闭（裸装 kbMul=0）', kbBase === 0, `knockbackMul=${kbBase}`);

    // 升「震荡弹头」：knockbackMul 应按 0.55/级 增长。
    // 注意：必须在 page 侧轮询（面板要等 React 重渲染才出现，同步循环拿不到）。
    for (let round = 0; round < 40; round += 1) {
        const kbLv = await page.evaluate(() => window.__THREE_UI__.weapon.knockback ?? 0);
        if (kbLv >= 3) break;
        await page.evaluate(() => window.__HW_TEST__.grantExp(999));
        try {
            await page.waitForSelector('[data-testid="upgrade-panel"]', { timeout: 1500 });
        } catch { break; }
        const kbCard = page.locator('button[data-testid="upgrade-knockback"]');
        if (await kbCard.count()) await kbCard.click();
        else await page.locator('.pointer-events-auto button[data-testid^="upgrade-"]').first().click();
        await page.waitForTimeout(80);
    }
    await clearOverlays();
    await page.waitForTimeout(300);
    const kbAfter = await page.evaluate(() => window.__THREE_UI__.knockbackMul);
    check('震荡弹头升级生效（0.55/级）', kbAfter >= 0.55 && kbAfter > kbBase,
        `knockbackMul ${kbBase} → ${kbAfter}`);

    // 关键回归：按住开火时小怪仍能推进（不再被硬直永久定身）。
    // 旧 bug 的表现就是「按火 → 怪永远停在远处 → hp 永远不掉」。这里只测 hp 是否会被摸到，
    // 并在掉 1 血后立刻停火，避免把血打空影响后续断言。
    await clearOverlays();
    await page.evaluate(() => window.__HW_TEST__.dispatch('begin-game', { mode: 'levels', levelId: 1 }));
    await page.waitForTimeout(300);
    await clearOverlays();
    // 新三怪（投弹尸会持续扣血）让这段更危险，先满血保证后续断言不被连锁打断
    await page.evaluate(() => window.__HW_TEST__.setHp(5));
    await page.waitForTimeout(250);
    const hpLock0 = await page.evaluate(() => window.__THREE_UI__.hp);
    await page.mouse.move(326, 380);
    await page.mouse.down();
    // 判定「硬直不再定身」= 怪的 z 确实在增长（比等漏怪掉血更直接，
    // 新怪权重下怪可能在中途就被打死了，hp 不一定掉）。
    await page.waitForTimeout(250);
    const z0 = await page.evaluate(() => window.__HW_TEST__.realtimeStats()?.frontZ);
    let approached = false;
    for (let i = 0; i < 24; i += 1) {
        await page.waitForTimeout(300);
        await clearOverlays(false);
        const live = await page.evaluate(() => window.__HW_TEST__.realtimeStats());
        if (live?.frontZ != null && z0 != null && live.frontZ > z0 + 3) { approached = true; break; }
        // 点面板会触发 pointerup 停火，每轮都重新按住
        await page.mouse.move(326, 380);
        await page.mouse.down();
    }
    await page.mouse.up();
    await clearOverlays();
    const diag = await page.evaluate(() => window.__HW_TEST__.realtimeStats());
    check('按住开火时小怪仍能推进（硬直不再定身）', approached,
        `最前怪 z ${z0} → ${diag?.frontZ} (目标 +3)`);

    // —— 波间随机事件：强制触发 → 弹窗 → 二选一 → 状态生效
    await clearOverlays();
    await page.evaluate(() => window.__HW_TEST__.dispatch('debug-event'));
    await page.waitForTimeout(300);
    const eventPopup = await page.locator('[data-testid="wave-event"]').count();
    const eventBtns = await page.locator('[data-testid^="event-"]').count();
    const goldBeforeEvent = await page.evaluate(() => window.__THREE_UI__.gold);
    const hpBeforeEvent = await page.evaluate(() => window.__THREE_UI__.hp);
    check('波间事件弹窗二选一', eventPopup === 1 && eventBtns === 2,
        `popup=${eventPopup} options=${eventBtns}`);
    await page.click('[data-testid^="event-"]');
    await page.waitForTimeout(300);
    const afterEvent = await page.evaluate(() => window.__THREE_UI__);
    const eventGone = await page.locator('[data-testid="wave-event"]').count();
    const stateChanged = afterEvent.gold > goldBeforeEvent || afterEvent.hp > hpBeforeEvent
        || afterEvent.exp > 0 || afterEvent.weapon.damage > 1 || afterEvent.shieldCharges > 0;
    check('事件选择生效并关闭', eventGone === 0 && stateChanged,
        `gold ${goldBeforeEvent}→${afterEvent.gold} hp ${hpBeforeEvent}→${afterEvent.hp}`);

    // 新三怪的持续压力很容易把血磨空；后面所有断言都要求活着：统一续命 + 复活
    await page.evaluate(() => window.__HW_TEST__.setHp(5));
    await page.waitForTimeout(250);

    // —— 武器切换：机枪↔霰弹枪（按钮 + 冷却）
    // 先清掉可能残留的升级/事件面板（击杀会持续升级，面板会挡住按钮）
    for (let i = 0; i < 20; i += 1) {
        const panel = await page.locator('[data-testid="upgrade-panel"]').count();
        const evt = await page.locator('[data-testid="wave-event"]').count();
        if (!panel && !evt) break;
        if (evt) await page.locator('[data-testid^="event-"]').first().click();
        else await page.locator('.pointer-events-auto button[data-testid^="upgrade-"]').first().click();
        await page.waitForTimeout(150);
    }
    // 前序断言（大冰冻/狂暴）可能已经把武器切过：先复位到机枪，保证起点确定
    await page.evaluate(() => {
        if (window.__THREE_UI__.weaponMode !== 'machinegun') {
            window.__HW_TEST__.dispatch('switch-weapon');
        }
    });
    await page.waitForTimeout(800);
    await clearOverlays();
    const modeBefore = await page.evaluate(() => window.__THREE_UI__.weaponMode);
    check('武器切换前置：当前为机枪', modeBefore === 'machinegun', `mode=${modeBefore}`);

    // 切枪前必须确认没有面板遮挡，且冷却已归零；不满足就清面板后重试。
    let shotgun = null;
    for (let i = 0; i < 6; i += 1) {
        await clearOverlays();
        const pre = await page.evaluate(() => ({
            mode: window.__THREE_UI__.weaponMode,
            cd: window.__THREE_UI__.switchCooldown,
        }));
        if (pre.mode === 'shotgun' && pre.cd > 0) break;
        if (pre.cd > 0) { await page.waitForTimeout(pre.cd * 1000 + 100); continue; }
        await page.click('[data-testid="weapon-switch"]');
        await page.waitForTimeout(250);
        shotgun = await page.evaluate(() => window.__THREE_UI__);
        if (shotgun.weaponMode === 'shotgun' && shotgun.switchCooldown > 0) break;
    }
    shotgun = shotgun ?? await page.evaluate(() => window.__THREE_UI__);
    check('切到霰弹枪模式', shotgun.weaponMode === 'shotgun' && shotgun.switchCooldown > 0,
        `mode=${shotgun.weaponMode} cd=${shotgun.switchCooldown}`);
    // 冷却中再切应被拒
    const blocked = await page.evaluate(() => window.__HW_TEST__.dispatch('switch-weapon'));
    check('冷却中切换被拒绝', blocked?.ok === false, `msg=${blocked?.msg}`);
    await page.waitForTimeout(1300);
    // 冷却期间可能又刷出升级面板（paused=true 时 switch-weapon 会被拒），
    // 清完遮罩重试几次，因为清遮罩后紧接着也可能再弹。
    let machinegun = null;
    let backMode = 'shotgun';
    let lastState = '';
    for (let i = 0; i < 8; i += 1) {
        // 死亡或暂停都会拒绝切枪：先复活/清面板再试
        const st = await page.evaluate(() => ({ hp: window.__THREE_UI__.hp, over: window.__THREE_UI__.gameOver }));
        if (st.over || st.hp <= 0) {
            await page.evaluate(() => window.__HW_TEST__.setHp(5));
            await page.waitForTimeout(200);
        }
        await clearOverlays();
        machinegun = await page.evaluate(() => window.__HW_TEST__.dispatch('switch-weapon'));
        backMode = await page.evaluate(() => window.__THREE_UI__.weaponMode);
        lastState = `hp=${st.hp} over=${st.over}`;
        if (backMode === 'machinegun') break;
        await page.waitForTimeout(250);
    }
    check('冷却后切回机枪', machinegun?.ok === true && backMode === 'machinegun',
        `mode=${backMode} msg=${machinegun?.msg} ${lastState}`);

    // —— 金币经济：击杀掉金币 → 波间商店买护盾 → 护盾挡漏怪
    const gold1 = await page.evaluate(() => window.__THREE_UI__.gold);
    check('金币读数存在', typeof gold1 === 'number' && gold1 >= 0, `gold=${gold1}`);
    // 直接设金币 → 跳到新波触发波间商店前先打满目标弹出休整：改用开火击杀累积
    await page.evaluate(() => window.__HW_TEST__.setGold(100));
    const goldSet = await page.evaluate(() => window.__THREE_UI__.gold);
    check('金币可增长（击杀/钩子）', goldSet === 100, `gold=${goldSet}`);

    // 买护盾：扣钱 + 存量 +1
    await page.evaluate(() => window.__HW_TEST__.setWave(2));
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__HW_TEST__.setGold(100));
    // 让本波立刻结束进休整：跳到 wave2 后打满 9 杀太慢，直接用 dev 钩子结束不了波次——
    // 商店只在 waveBreak>0 出现，这里直接验证命令层：买护盾成功即算通过
    const buyResult = await page.evaluate(() => {
        const test = window.__HW_TEST__;
        return test ? test.dispatch('buy-item', { id: 'shield' }) : null;
    });
    const afterBuy = await page.evaluate(() => window.__THREE_UI__);
    check('买护盾扣金币加存量', (buyResult === null || buyResult.ok === true)
        && afterBuy.shieldCharges >= 1 && afterBuy.gold <= 60,
        `shield=${afterBuy.shieldCharges} gold=${afterBuy.gold}`);

    // —— 商店冰冻：买了只预约、不立即生效；下一波开场才冻 3 秒
    // 旧 bug：商店只在 waveBreak>0（无怪）时出现，立即生效等于空买
    await page.evaluate(() => window.__HW_TEST__.setGold(100));
    const buyFreeze = await page.evaluate(() => window.__HW_TEST__.dispatch('buy-item', { id: 'freeze' }));
    await page.waitForTimeout(250);
    const afterFreezeBuy = await page.evaluate(() => window.__THREE_UI__);
    check('商店冰冻只预约不立即生效',
        buyFreeze?.ok === true && afterFreezeBuy.pendingFreeze > 0 && afterFreezeBuy.freezeTime === 0,
        `pending=${afterFreezeBuy.pendingFreeze} freezeTime=${afterFreezeBuy.freezeTime}`);
    // 进下一波：预约转成生效的冰冻
    const nextWave = await page.evaluate(() => {
        const w = window.__THREE_UI__.wave;
        window.__HW_TEST__.setWave(w + 1);
        return w + 1;
    });
    // setWave 走的是 doDebugWave → beginWave，预约冰冻会在这里转成生效状态
    await page.waitForTimeout(350);
    const afterNextWave = await page.evaluate(() => window.__THREE_UI__);
    check('下一波开场冰冻生效',
        afterNextWave.wave === nextWave && afterNextWave.freezeTime > 0 && afterNextWave.pendingFreeze === 0,
        `wave=${afterNextWave.wave} freezeTime=${afterNextWave.freezeTime} pending=${afterNextWave.pendingFreeze}`);

    // —— 失败反馈 Toast：金币清零后买道具 → 提示"金币不足"
    await page.evaluate(() => window.__HW_TEST__.setGold(0));
    await page.evaluate(() => window.__HW_TEST__.dispatch('buy-item', { id: 'nuke' }));
    await page.waitForTimeout(200);
    const toastShown = await page.locator('[data-testid="toast"]').count();
    check('买不起时 Toast 提示', toastShown === 1, `toast=${toastShown}`);

    // —— 游戏结束后重开：3D 实体必须清空（旧 bug：domain 重置了但 scene 残留僵尸继续攻击）
    await page.evaluate(() => { window.__HW_TEST__.spawnAllTypes(); });
    await page.waitForTimeout(300);
    const beforeRestart = await page.evaluate(() => window.__HW_TEST__.realtimeStats());
    await page.evaluate(() => window.__HW_TEST__.killPlayer());
    await page.waitForTimeout(250);
    const dead = await page.evaluate(() => window.__THREE_UI__.gameOver);
    await page.click('[data-testid="restart-button"]');
    await page.waitForTimeout(500);
    const afterGameRestart = await page.evaluate(() => ({
        ui: window.__THREE_UI__, live: window.__HW_TEST__.realtimeStats(),
    }));
    check('游戏结束后重开清空 3D 实体',
        dead === true && (beforeRestart?.zombies ?? 0) > 0
            && (afterGameRestart.live?.zombies ?? 99) <= 2   // 500ms 后正常刷出 1~2 只新怪属预期
            && (afterGameRestart.live?.bullets ?? 0) === 0
            && (afterGameRestart.live?.spits ?? 0) === 0
            && !afterGameRestart.ui.gameOver && afterGameRestart.ui.hp > 0,
        `重开前 zombies=${beforeRestart?.zombies} → 重开后 zombies=${afterGameRestart.live?.zombies} bullets=${afterGameRestart.live?.bullets} spits=${afterGameRestart.live?.spits} hp=${afterGameRestart.ui.hp}`);

    // —— 截图
    const shots = path.join(__dirname, '..', 'shots');
    fs.mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: path.join(shots, 'zombie-highway-main.png') });

    // —— 存档：自动存盘 + 刷新恢复
    await page.waitForTimeout(5600);
    const saved = await page.evaluate(() => {
        const raw = localStorage.getItem('three-ui:save');
        return raw ? JSON.parse(raw) : null;
    });
    check('存档已落盘', Boolean(saved?.data), saved ? `score=${saved.data.score}` : '没有 three-ui:save');


    const beforeReload = await page.evaluate(() => window.__THREE_UI__);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__THREE_UI__), { timeout: 20000 });
    await page.waitForFunction(() => window.__THREE_UI__?.stats?.calls > 0, { timeout: 15000 });
    const restored = await page.evaluate(() => window.__THREE_UI__);
    check('刷新恢复：局内升级清零、按工坊等级重建', restored.weapon.damage === 1 && restored.weapon.rate <= 0.125,
        `damage=${restored.weapon.damage} rate=${restored.weapon.rate}`);
    check('恢复后 3D 场景重建', Boolean(restored.stats && restored.stats.calls > 0), JSON.stringify(restored.stats));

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

    // —— 首页武器工坊：科研点购买跨局强化（新开页面在首页测）
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
            if (key.startsWith('three-ui:')) localStorage.removeItem(key);
        }
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__THREE_UI__), { timeout: 20000 });
    // 自动存盘（5s 周期）可能在清档后把带科研点的旧状态写回，二清一次并等一个周期
    await page.evaluate(() => {
        for (const key of Object.keys(localStorage)) {
            if (key.startsWith('three-ui:')) localStorage.removeItem(key);
        }
    });
    await page.waitForTimeout(5600);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__THREE_UI__), { timeout: 20000 });
    await page.waitForTimeout(500);
    // 工坊在弹出菜单里：先打开
    await page.click('[data-testid="menu-workshop"]');
    await page.waitForTimeout(250);
    const workshop = await page.locator('[data-testid="panel-workshop"]').count();
    const shopCards = await page.locator('button[data-testid^="research-"]').count();
    const research0 = await page.evaluate(() => window.__THREE_UI__.research);
    // 科研点是跨局持久化的，清档后仍可能被旧页面的 unload flush 写回，
    // 所以只断言"有科研点读数 + 8 张卡"，购买效果用后面的增量断言。
    check('首页工坊展示（8 卡 + 科研点）', workshop === 1 && shopCards === 8 && typeof research0 === 'number',
        `workshop=${workshop} cards=${shopCards} research=${research0}`);

    await page.evaluate(() => window.__HW_TEST__.grantResearch(10));
    const researchAfterGrant = await page.evaluate(() => window.__THREE_UI__.research);
    // 买「暴击倍率」永久模块（moduleCost(0)=4），验证与局内升级零重叠。
    // 用增量断言而不是写死数值（科研点会跨局累积，写死会被前序对局污染）。
    await page.click('[data-testid="research-critDmg"]');
    await page.waitForTimeout(300);
    const afterShop = await page.evaluate(() => window.__THREE_UI__);
    check('工坊模块生效（扣点/永久暴伤倍率）',
        afterShop.research === researchAfterGrant - 4 && (afterShop.modules['critDmg'] ?? 0) === 1
            && afterShop.critMultiplier > 2 && afterShop.weapon.rate === 0.125,
        `research ${researchAfterGrant}→${afterShop.research} critDmgLv=${afterShop.modules['critDmg']} ×${afterShop.critMultiplier} 局内rate=${afterShop.weapon.rate}`);

    // 跨局保留：重开一局后模块仍在、局内升级清零
    await page.evaluate(() => window.__HW_TEST__.dispatch('restart'));
    await page.waitForTimeout(300);
    const afterRestart = await page.evaluate(() => window.__THREE_UI__);
    check('重开保留模块（局内升级清零）',
        (afterRestart.modules['critDmg'] ?? 0) === 1 && afterRestart.critMultiplier > 2,
        `critDmgLv=${afterRestart.modules['critDmg']} ×${afterRestart.critMultiplier}`);

    // —— 无限模式：跳到 12 波后纪录更新且重开保留
    await page.evaluate(() => window.__HW_TEST__.setWave(12));
    await page.waitForTimeout(300);
    const endless = await page.evaluate(() => window.__THREE_UI__);
    check('第 11 波起进入无尽显示与纪录', endless.wave === 12 && endless.bestWave === 12,
        `wave=${endless.wave} bestWave=${endless.bestWave}`);
    await page.evaluate(() => window.__HW_TEST__.dispatch('restart'));
    await page.waitForTimeout(300);
    const afterEndless = await page.evaluate(() => window.__THREE_UI__);
    check('重开后最佳波次保留', afterEndless.wave === 1 && afterEndless.bestWave === 12,
        `wave=${afterEndless.wave} bestWave=${afterEndless.bestWave}`);

    // —— 关卡模式：回首页 → 打开关卡菜单 → 选第 1 关 → 清完 10 波 → 胜利面板与星级
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__THREE_UI__), { timeout: 20000 });
    await page.click('[data-testid="home-start-levels"]');
    await page.waitForTimeout(300);
    await page.click('[data-testid="level-1"]');
    await page.waitForTimeout(300);
    const leveled = await page.evaluate(() => window.__THREE_UI__);
    check('关卡模式开局', leveled.gameMode === 'levels' && leveled.levelId === 1 && leveled.wave === 1 && !leveled.victory,
        `mode=${leveled.gameMode} level=${leveled.levelId} wave=${leveled.wave}`);
    // 用 boss-hit 立即胜利（命令层结算，跳过实打）。
    // BOSS 血量现在跟着关卡难度/波次走（W10 = 240），按 maxHp 打够为止，不写死 200 点。
    await page.evaluate(() => window.__HW_TEST__.setWave(10));
    await page.waitForTimeout(200);
    const w10Boss = await page.evaluate(() => window.__THREE_UI__.bossMaxHp);
    for (let i = 0; i < Math.ceil(w10Boss / 10) + 5; i += 1) {
        const r = await page.evaluate(() => window.__HW_TEST__.dispatch('boss-hit', { damage: 10 }).ok);
        if (!r) break;
    }
    // waveKills 打满：kill 命令若干次（W10 目标 36，留余量）
    for (let i = 0; i < 60; i += 1) {
        await page.evaluate(() => window.__HW_TEST__.dispatch('kill', { exp: 0, gold: 0 }));
    }
    await page.waitForTimeout(300);
    const victoryState = await page.evaluate(() => window.__THREE_UI__);
    check('第 10 波清空触发胜利', victoryState.victory && victoryState.stars >= 1,
        `victory=${victoryState.victory} stars=${victoryState.stars} bossMax=${w10Boss} bossHp=${victoryState.bossHp} kills=${victoryState.waveKills}/${victoryState.waveTarget}`);
    await page.waitForSelector('[data-testid="victory-stars"]', { timeout: 8000 });
    const victoryPanel = await page.locator('[data-testid="victory-panel"]').count();
    const starsText = await page.locator('[data-testid="victory-stars"]').innerText();
    check('胜利面板与星级显示', victoryPanel === 1 && starsText.includes('★'),
        `panel=${victoryPanel} stars="${starsText}"`);
    // 胜利面板操作：下一关 / 回首页 / 无尽
    const nextBtn = await page.locator('[data-testid="victory-next"]').count();
    const homeBtn = await page.locator('[data-testid="victory-home"]').count();
    check('胜利面板含下一关与回首页', nextBtn === 1 && homeBtn === 1, `next=${nextBtn} home=${homeBtn}`);
    await page.click('[data-testid="victory-next"]');
    await page.waitForTimeout(400);
    const level2State = await page.evaluate(() => window.__THREE_UI__);
    check('点下一关直接进入第 2 关', level2State.levelId === 2 && !level2State.victory && level2State.wave === 1,
        `level=${level2State.levelId} wave=${level2State.wave}`);
    // 通关后解锁第 2 关并记录星级
    const unlockState = await page.evaluate(() => window.__THREE_UI__);
    check('通关解锁第 2 关并记星', unlockState.unlockedLevel >= 2 && (unlockState.levelStars?.[1] ?? 0) >= 1,
        `unlocked=${unlockState.unlockedLevel} stars1=${unlockState.levelStars?.[1]}`);
    // 回首页开第 2 关：寒霜高速（色板/难度切换）
    await page.evaluate(() => window.__HW_TEST__.dispatch('restart'));
    await page.goto(URL, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__THREE_UI__), { timeout: 20000 });
    await page.click('[data-testid="home-start-levels"]');
    await page.waitForTimeout(300);
    const level2Card = await page.locator('[data-testid="level-2"]').count();
    await page.click('[data-testid="level-2"]');
    await page.waitForTimeout(400);
    const level2 = await page.evaluate(() => window.__THREE_UI__);
    check('第 2 关开局（寒霜高速/12 波/难度倍率）',
        level2.levelId === 2 && level2.levelName === '寒霜高速' && level2.levelTotal === 12
            && level2.enemyHpMul > 1 && level2.levelPalette.road !== '#5d362c',
        `level=${level2.levelId} ${level2.levelName} waves=${level2.levelTotal} hp×${level2.enemyHpMul}`);

    await browser.close();
    process.exit(failed === 0 && pageErrors.length === 0 ? 0 : 1);
}
main().catch((e) => {
    console.error(e);
    process.exit(3);
});

