# AGENTS.md · {{GAME_NAME}}（three_wave 模板）

本项目从 `h5-game-factory` 的 `three_wave` 模板生出（形态 3/4：Three + React DOM，波次射击玩法）。
框架版本见 `hgf_lock.json`。

**这不是空壳骨架，是一套跑得起来的完整玩法**：射击主循环、波次推进、9 种机制小怪 + BOSS、
升级三选一、每日修饰、成就、工坊、关卡/无尽双模式都已经接好。改皮换数就是新游戏。

## 这条形态的边界

**2D 的东西都是 UI，走 React DOM；3D 只管场景与可交互对象。**
不要为了"统一"把面板画进 canvas，也不要为了"炫"把 UI 做成 3D。

## 一个游戏只改这几个地方

| 位置 | 管什么 |
|---|---|
| `src/game/data/**`（`game-data.ts` 为聚合入口） | 全部数值：武器/武器模式、9 项局内升级、8 个工坊模块、9 怪 + BOSS、波次表、20 关种子表、每日修饰、成就、波间事件、BOSS/击退/小怪成长参数 |
| `src/game/domain/highway-state.ts` | 玩法规则：kill/leak/toxic/boss-hit/boss-killed/pickup-skill/choose-upgrade/buy-item/research-buy、波次推进、双货币、狂暴、成就、存档 |
| `src/game/scene/highway-scene.ts` | 3D：公路与炮台、21+5 部件 InstancedMesh 敌人、BOSS 召唤/酸弹、毒区圆、弹道与碰撞、每帧特效 |
| `src/ui/HighwayHud.tsx` | 战斗 HUD、暂停菜单、波间商店、升级三选一、胜利/失败面板 |
| `src/ui/HighwayView.tsx` | Three 装配、输入、WebAudio 音效与 BGM、飘字/闪屏/准星特效层 |
| `src/ui/HomeScreen.tsx` | 首页与弹出菜单（选关/工坊/每日/成就/图鉴/玩法） |
| `src/index.css` 的 `@theme` | 配色、字号、飘字动画、`.hw-stage` 竖屏 letterbox |
| `scripts/verify.cjs` | 浏览器验收断言 |

`src/framework/hgf/` 与 `src/app/game.ts` **不要改**。

## 硬规则

1. **玩法规则只写在 domain**。组件里出现 `coins -= x` 一律打回。
2. **UI 不改状态**：只 `dispatch(command)`，状态变了由框架同步。
3. **数字走 `formatNumber()`**，不自己拼万/亿。
4. **颜色字号只从 Tailwind `@theme` token 出**，不写字面色值。
5. **不改 `src/framework/hgf/`**。要改 → 回工厂改 → `tools/hgf-sync.mjs <本项目>`。
6. **存档加字段不用迁移**；改字段名/语义必须写迁移并升 `VERSION`。
7. **Three 只有一个 rAF**（`ThreeHost` 内部）。场景文件里不许建 `setAnimationLoop` / `requestAnimationFrame`。
8. **每帧读 `runtime.getSnapshot()`**；命中/漏怪只 `dispatch('kill' | 'leak')`，场景不直接改分数和生命。
9. **React 面板不穿透**：HUD/升级面板 `pointer-events: auto` 吃掉自己的点击，canvas 只接收画布上的指针事件。
10. **受击硬直只做视觉，不许把速度归零**。`stagger(0.13s)` 短于高射速武器的射击间隔，
    一旦用它当定身条件，怪会被永久锁在远处（这个坑模板里已经踩过并修好，别改回去）。
11. **击退必须走冷却**（`BALANCE.knockbackCooldown`）。每发都推会让 16 发/秒的机枪把怪
    每秒推出去 6 个身位，比怪的前进速度快 3 倍。
12. **BOSS 血量用 `bossHpFor(wave, hpMul, endless, totalWaves)`**，不要读死表；
    否则高阶关卡的 BOSS 会比杂兵还软。
13. **小怪倍率用 `enemyHpMulFor()` / `enemySpeedMulFor()`**（关卡难度 × 波次成长），
    不要直接用 `levelDef().hpMul`——那是整关不变的常数，玩家 10 波能涨 12× DPS。
14. **改完跑测试**：`npx tsc --noEmit` + 下面的 verify，红了不许提交。

## 每次改完跑什么

```bash
npx tsc --noEmit
npx vite --port 5199
node scripts/verify.cjs
npx vite build
```

## 这个模板提供的战斗系统

| 系统 | 位置 | 怎么调 |
|---|---|---|
| 波次推进 | `WAVES` + `waveConfig()`（超表长公式外推） | 改 `WAVES` 每行的 `targetKills / spawnInterval / batch` |
| 小怪成长 | `enemyHpMulFor()` · `BALANCE.enemyHpEndMul` | 改 `enemyHpEndMul`（每关末波 = 首波的几倍，默认 10） |
| BOSS | `BOSS_TYPE` + `bossHpFor()` + `BALANCE.boss*` | 霸体/击退抗性/酸弹间隔/狂暴阈值都在 `BALANCE` |
| 击退 | 局内升级「震荡弹头」+ `knockbackCooldown` | 改 `knockbackPerLevel`（每级距离）与冷却秒数 |
| 冰冻 | `freezeTime`（BOSS 掉落 4s / 商店 3s） | 改 `skillFreezeAll` / `freezeDuration` |
| 关卡难度 | `LEVEL_SEEDS` 每关一行；`buildLevel()` 公式 | 加关 = 加一行种子 |
| 关卡特性 | `LEVEL_TRAITS` | `zombieSpeedMul / expMul / leakDamage / startGold` |

## 同步框架

```bash
# 在工厂里执行
node tools/hgf-sync.mjs <本项目路径> --check   # 只看有没有漂移
node tools/hgf-sync.mjs <本项目路径>            # 覆盖到最新框架
```

## 提交

`feat:/fix:/balance:/ui:/docs:/test:/chore:` + 中文描述；正文写改了哪些文件、verify 结果。
