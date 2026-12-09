# 三套模板对照

同一层框架（`framework/hgf` 的 core/app/platform 逐字共用），只换渲染基座与 UI。
**界面层不许混用**：别在 ui_flat 里 import three，别在 three_ui 里 import phaser。

| | `ui_flat` | `three_ui` | `text_idle` |
|---|---|---|---|
| 形态 | 1 · 纯 2D 玩法 | 3/4 · 3D 场景 + 2D 界面 | 5 · 纯文字数值 |
| 渲染 | Phaser 4 画布 | Three 画布 + DOM | 纯 DOM（零 canvas） |
| UI | RexUI（canvas 内） | React DOM + Tailwind 4 | React DOM + Tailwind 4 |
| 状态订阅 | `GameShell` 手动 refresh | Zustand `bindRuntime` | Zustand `bindRuntime` |
| 领域状态 | `TycoonState`（`src/game/domain/tycoon-state.ts`） | `ShopState`（`src/game/domain/shop-state.ts`） | `MayorState`（`src/game/domain/mayor-state.ts`） |
| 存档前缀 | `ui-flat:` | `three-ui:` | `mayor:` |
| dev 端口 | 5193 | 5194 | 5196 |
| verify 环境变量 | `UI_FLAT_URL` | `THREE_UI_URL` | `MAYOR_URL` |
| 现有验收 | 6 项 smoke + 5 项存档 | 13 项（含 3D 拾取 / DOM 不穿透） | 8 项（含零 canvas 断言） |
| 适合 | 消除、塔防、2D 经营 | 3D 展厅、摆放、3D 玩法+面板 | 放置、文字冒险、施政模拟 |
| 代价 | 没有美术时是纯色块 | 业务 chunk 大（React+Motion+Zustand ≈127KB gzip） | 无画面表现力 |

## 只改这几处（通用版；以项目 AGENTS.md 为准）

| 模板 | 位置 | 管什么 |
|---|---|---|
| 全部 | `src/game/data/**`（`game-data.ts` 为聚合入口） | 全部数值：商品/政策、升级曲线、节奏（运行时只读） |
| ui_flat | `src/game/domain/tycoon-state.ts` | 玩法规则、`do_*`、存档字段 |
| three_ui | `src/game/domain/shop-state.ts` | 同上 |
| text_idle | `src/game/domain/mayor-state.ts` | 同上 |
| ui_flat | `src/game/pages/*.ts`（继承 `BasePage`）+ `src/scenes/` 注册 | 页面 |
| three_ui | `src/game/scene/shop-scene.ts` | 3D 场景：光照、模型、动画 |
| three_ui / text_idle | `src/ui/*.tsx` | React 面板 |
| ui_flat | `src/theme/tokens.ts` | 配色字号（canvas 内） |
| three_ui / text_idle | `src/index.css` 的 `@theme` 块 | 配色字号圆角 |

**不要改**：`src/framework/hgf/`、场景装配（`main.ts` / `main.tsx`）、存档接线
（`save-wiring.ts`）、`src/app/game.ts`。

## 使用 CCGS harness 时额外落地的文件

如果新建项目时用了 `--ccgs`，除上表“只改这几处”外，还会额外生成/管理：

- `.claude/`：CCGS skills/agents/hooks/rules/scripts
- `studio-tests/`：CCGS harness 自测目录
- `CLAUDE.md`：由 `HGF:BEGIN/END` 与 `CCGS:BEGIN/END` marker 管理
- `docs/framework-lock.json`：锁定 HGF/CCGS 版本
- `.gitignore` 中的 `CCGS:BEGIN/END` marker 块

这些不是游戏玩法文件，不要在这里改数值、玩法或 UI；升级走 `"$HGF" ccgs-sync <项目目录>`。

## 加页面 / 面板的三个步骤

### ui_flat（canvas 内页面）

```ts
// 1. src/game/pages/my-page.ts
export class MyPage extends BasePage {
    readonly title = '我的页';
    build(): void { /* this.text() / this.card()；按钮走 new RexUi(this.scene).button() */ }
    refresh(snapshot: GameSnapshot): void { /* 只改文字，不重建对象 */ }
}

// 2. src/scenes/main-scene.ts 里 this.shell.addPage(new MyPage(...))
// 3. scripts/verify.cjs 补断言（页数 +1 + 能切过去）
```

### three_ui / text_idle（DOM 面板）

```tsx
// 1. src/ui/MyPanel.tsx —— 组件只 dispatch，状态用 useStore(binding.store, selector)
// 2. ShopView.tsx / MayorView.tsx 里挂上
// 3. scripts/verify.cjs 补 data-testid 断言
```

## React 模板的 StrictMode 铁律

```ts
// ✅ src/app/game.ts（模块级，只建一次）
const game = createGame();

// ✅ 组件 cleanup 只停会话副作用
return () => game.stopSession();

// ❌ 任何地方调 destroy()（解绑 store → UI 死掉，表现为"点了没反应但存档是对的"）
```

## 已知坑速查（改代码前扫一眼）

| 坑 | 症状 | 出处 |
|---|---|---|
| RexUI 没有 `add.button` | 方法不存在 | docs/03 第 1 条 |
| RexUI 组件创建后不布局 | 全叠在 (0,0) 尺寸 1×1 | docs/03 第 5 条（必须 `layout()`，addPage 后再 layout） |
| Phaser Container hitArea | 点 A 命中 B / 有点没反应 | docs/06 第 1 条（输入用独立 Rectangle） |
| StrictMode 解绑 store | 点了没反应但存档对 | docs/07（stopSession ≠ destroy） |
| Three 材质过曝 | 浅色商品变白 | docs/07（roughness 0.85 / 降光强） |
| `Vector3.project()` | 手动投影越界且不变 | spike-c RESULTS（先 `camera.updateMatrixWorld()`） |
| `fonts.ready` 假阴性 | 字体检测总 false | docs/04（先 `fonts.load()` 再 `check()`） |
| 懒加载引擎 | 首屏多背 381KB gzip | docs/04（非当前形态的引擎必须 `React.lazy`） |
