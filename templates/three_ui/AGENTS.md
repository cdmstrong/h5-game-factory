# AGENTS.md · {{GAME_NAME}}（three_ui 模板）

本项目从 `h5-game-factory` 的 `three_ui` 模板生出（形态 3：Three + React DOM，3D 场景 + 2D 界面）。
框架版本见 `hgf_lock.json`。

## 这条形态的边界

**2D 的东西都是 UI，走 React DOM；3D 只管场景与可交互对象。**
不要为了"统一"把面板画进 canvas，也不要为了"炫"把 UI 做成 3D。

## 一个游戏只改五个地方

| 位置 | 管什么 |
|---|---|
| `src/game/data/**`（`game-data.ts` 为聚合入口） | 全部数值：商品、升级曲线、节奏 |
| `src/game/domain/shop-state.ts` | 玩法规则、`do_*`、存档字段 |
| `src/game/scene/shop-scene.ts` | 3D 场景：光照、模型、动画 |
| `src/ui/*.tsx` | React 面板 |
| `src/index.css` 的 `@theme` | 配色、字号、圆角 |

`src/framework/hgf/` 与 `src/app/game.ts` **不要改**。

## 硬规则

1. **玩法规则只写在 `domain/`**。组件里出现 `coins -= x` 一律打回。
2. **组件不改状态**：只 `dispatch(command)`，状态变了由 `bindRuntime` 同步过来。
3. **组件不许直接 `useStore.setState` 改玩法数值**——那是第二份真相。
4. **数字走 `formatNumber()`**，不在组件里拼万/亿。
5. **颜色字号只从 Tailwind `@theme` token 出**（`bg-shop-panel` / `text-shop-accent`），不写字面色值。
6. **不改 `src/framework/hgf/`**。要改库 → 回工厂改 → 同步 → 跑 smoke。
7. **`game` 单例必须在 React 之外创建**（`src/app/game.ts`）。
   在组件里建会让 StrictMode 建出两份。
8. **组件 cleanup 里只调 `stopSession()`，不要调 `destroy()`**。
   StrictMode 会 mount → unmount → mount，`destroy()` 会解绑 store 导致 UI 死掉。
9. **Three 只有一个 rAF**（`ThreeHost` 内部）。不要自己再开 `requestAnimationFrame` 或 `setAnimationLoop`。
10. **每帧读 `runtime.getSnapshot()`**，不要用 React state 驱动 3D 动画（会晚一帧）。
11. **DOM 面板与 canvas 分层**：面板 `pointer-events: auto` 吃掉自己的点击，3D 拾取只在 canvas 上发生。
12. **Three 资源必须 dispose**：`runtime.dispose()` 会遍历 scene 释放 geometry/material/texture。
    自己 new 的 RenderTarget / 大贴图要单独释放。
13. **Motion 只做 DOM 面板动画**，不许进 3D 场景，也不许包住 `ThreeHost`。
14. **存档改语义必须写迁移**并升 `VERSION`；加字段不用（`fromDict` 给默认值）。
15. **改完跑 `npx vitest run` 与 `node scripts/verify.cjs`**，红了不许提交。

## 每次改完跑什么

```bash
cd ../.. && npx vitest run          # 域层单测
cd templates/three_ui
npx vite --port 5194                # 起开发服务器
node scripts/verify.cjs             # 浏览器验收（含 3D 拾取）
npx vite build                      # 体积检查
```

## 提交

`feat:/fix:/balance:/ui:/docs:/test:/chore:` + 中文描述；
正文写改了哪些文件、verify 结果。一次提交只做一件事。
