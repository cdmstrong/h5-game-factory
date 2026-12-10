# AGENTS.md · 在这个工厂里干活的规矩

适用对象：AI 与人。目标是**同一套框架能连续产出多款游戏**，规矩围绕"可复用"。

## 五形态与模板

| 形态 | 例子 | 技术 | 模板 |
|---|---|---|---|
| 1 纯 2D 玩法 | 消除、塔防、2D 经营 | Phaser 4 + RexUI | `ui_flat` |
| 2 3D 场景 + 2D 玩法对象 | 3D 战场 + 2D 弹幕 | Phaser + RexUI + Three（双 canvas） | 未做 |
| 3 3D 场景 + 2D 界面 | 超市经营 | Three + React DOM | `three_ui` ✅ |
| 4 3D 玩法 + 面板 | 坦克 Demo、波次射击 | Three + DOM | `three_ui` ✅ / `three_wave` ✅ |
| 5 纯文字数值 | 放置、文字冒险、数值模拟 | Vite + React DOM（零引擎） | `text_idle` ✅ |

判断口诀：**2D 的东西是 UI 就别上 Phaser；只有 2D 对象参与玩法才值得双 canvas。**

**要做的游戏有「波次/敌人推进/射击/塔防」**：直接用 `three_wave`，不要从 `three_ui` 从零搭。
它自带波次推进、小怪成长、BOSS、升级三选一、关卡/无尽双模式，见 `docs/10-波次射击模板.md`。

## 硬规则

1. **玩法规则只写在 `game/domain/`**。页面里出现 `coins -= x`、`stock[id] += y` 一律打回。
2. **页面不改状态**，只能 `runtime.dispatch(command)`。
3. **数字只从 `formatNumber()` 出**，不许在页面里 `value.toFixed(1) + '万'`。
4. **颜色和字号只从 `theme/tokens.ts` 出**，不写 `0x54c2f0`、不手写字号。
5. **不新增全局单例**。要共享就放 runtime 或 platform。
6. **不改 `src/framework/hgf/`**。要改库 → 回工厂改 → 同步 → 跑 smoke。
7. **存档加字段不用迁移**（`fromDict` 给默认值）；**改字段名/语义必须写迁移**并把 `VERSION` +1。
8. **`src/game/data/**` 运行时只读**；`game-data.ts` 只做聚合导出，不许在规则代码里改数据模块。
9. **新页面必须挂进 smoke 断言**（页数 +1 + 能切过去），并补一张截图。
10. **提交前跑 `npx vitest run` 与 `node scripts/verify.cjs`**，红了不许提交。
11. **广告奖励走 `RewardGate.claim()`**，不许拿 `outcome === 'completed'` 直接发奖。
12. **内购发货走 `deliverOnce()`**，只看 `resultCode`（0/8/9/10）；
    非内购渠道必须放开付费锁（`isUnlocked` 已处理）。
13. **Container 的输入用独立 Rectangle**，不要在 Container 上算 hitArea 偏移
    （见 `docs/06` 第 1 条，这个坑会让按钮"看着有点、点了没反应"）。
14. **Scene 子类的方法不能叫 `create`**，用 `make*` / `build*`。
15. **`document.fonts.ready` 不能单独用来判断字体加载**，必须先 `fonts.load()`。
16. **React 模板里，单例必须在 React 之外创建**（`src/app/game.ts`）；
    组件 cleanup 只调 `stopSession()`，**不许调 `destroy()`**——
    StrictMode 双挂载会解绑 store，表现为"点了按钮 UI 不动"。
17. **渲染宿主只有一个循环**：Three 在 `ThreeHost` 内部、Babylon 在 `render-babylon/babylon-runtime.ts`；组件里不许再开 `requestAnimationFrame` 驱动 3D 场景，也不许自己调 `scene.render()`。
18. **每帧读 `runtime.getSnapshot()`**，不要用 React state 驱动 3D 动画（会晚一帧）。

## 一个游戏只改这几处（按模板）

**`ui_flat`（形态 1）**

| 位置 | 管什么 |
|---|---|
| `src/game/data/**`（`game-data.ts` 为聚合入口） | 全部数值 |
| `src/game/domain/tycoon-state.ts` | 玩法规则、`do_*`、存档字段 |
| `src/game/pages/*.ts` | 页面（继承 `BasePage`） |
| `src/theme/tokens.ts` | 配色、字号、间距 |

**`text_idle`（形态 5）**

| 位置 | 管什么 |
|---|---|
| `src/game/data/**`（`game-data.ts` 为聚合入口） | 全部数值：政策、事件、节奏 |
| `src/game/domain/mayor-state.ts` | 玩法规则、`do_*`、存档字段 |
| `src/ui/*.tsx` | React 面板 |
| `src/index.css` 的 `@theme` | 配色、字号 |

**`three_ui`（形态 3）**

| 位置 | 管什么 |
|---|---|
| `src/game/data/**`（`game-data.ts` 为聚合入口） | 全部数值 |
| `src/game/domain/shop-state.ts` | 玩法规则、`do_*`、存档字段 |
| `src/game/scene/shop-scene.ts` | 3D 场景（光照、模型、动画） |
| `src/ui/*.tsx` | React 面板 |
| `src/index.css` 的 `@theme` | 配色、字号、圆角 |

**`three_wave`（形态 3/4，波次射击）**

| 位置 | 管什么 |
|---|---|
| `src/game/data/**`（`game-data.ts` 为聚合入口） | 全部数值：武器/9 升级/8 模块/9 怪+BOSS/波次表/20 关种子/每日/成就/事件 |
| `src/game/domain/highway-state.ts` | 玩法规则、命令处理、波次推进、双货币、成就、存档 |
| `src/game/scene/highway-scene.ts` | 3D：公路炮台、InstancedMesh 敌人、BOSS 召唤/酸弹、弹道碰撞 |
| `src/ui/HighwayHud.tsx` · `HighwayView.tsx` · `HomeScreen.tsx` | 战斗 HUD / Three 装配与特效层 / 首页菜单 |
| `src/index.css` 的 `@theme` | 配色、字号、飘字动画 |

## 加一个页面 / 面板

**`ui_flat`**：写 `src/game/pages/my-page.ts` → `main-scene.ts` 里 `addPage` → `verify.cjs` 补断言。

**`three_ui`**：写 `src/ui/MyPanel.tsx` → `ShopView.tsx` 里挂上 → `verify.cjs` 补断言。

主壳、页面基类、RexUI 适配层、Three 运行时、存档、数字格式化都在 `src/framework/` 与 `src/scenes/`，**不要改**。

## 改了框架（framework/hgf）之后

```bash
pnpm sync:fix          # 刷进所有模板
pnpm release           # 同步检查 + 单测 + 浏览器验收，红了不许提交
```

游戏项目里发现框架有 bug：回工厂改，再 `pnpm sync:fix`，**不要改模板里的拷贝**（`pnpm sync` 会查出漂移）。

## 每次改完跑什么

在工厂根目录：

```bash
npx vitest run                      # 所有模板的域层单测（秒级）
```

在具体模板目录：

```bash
# ui_flat（形态 1）
npx vite --port 5193
node scripts/verify.cjs
node scripts/verify-save.cjs        # 改了存档相关才跑

# three_ui（形态 3）
npx vite --port 5194
node scripts/verify.cjs             # 含 3D 拾取与 DOM 不穿透

# three_wave（形态 3/4，波次射击）
npx vite --port 5199
node scripts/verify.cjs             # 战斗系统 + 元系统，70+ 断言

# text_idle（形态 5）
npx vite --port 5196
node scripts/verify.cjs             # 零 canvas 断言

# 两个都要
npx vite build                      # 体积与产物检查
```

## 提交

`feat:/fix:/balance:/ui:/docs:/test:/chore:` + 中文描述；
正文写改了哪些文件、smoke 结果。一次提交只做一件事。

## 流程索引

完整流程按需读，不要一次全读；本文件只保留常驻硬规则。

- GitHub / 建仓 / remote / SSH / private：`docs/workflows/github.md`
- 多语言 / 中英文 / locale / 漏翻：`docs/workflows/i18n.md`
- 多端操作 / 手机 / 键盘鼠标 / 虚拟摇杆 / 输入映射：`docs/workflows/input-mapping.md`
- 双层框架 / 版本锁定 / harness：`docs/HARNESS.md`
- 工具链细节：`docs/08-Factory工具链.md`

默认：GitHub 仓库 private，remote 用 SSH；public 必须用户明确授权。
