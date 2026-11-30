# 07 · Phase 2：`three_ui` 模板

> 状态：**完成**。形态 3（Three + React DOM）落地。
> 单测 28 个 + 浏览器验收 13 项全部通过。

## 模板是什么

一间 3D 小店：

```text
3D 层（Three）            2D 层（React DOM）
├── 4 个展台方块          ├── 右侧面板（金币/声望/客流/售出）
├── 柜台 + 地面           ├── 货架列表（4 个商品 + 进货按钮）
├── 背景柱阵              ├── 升级页签
└── 点击方块可进货        └── Toast 提示
```

四个商品的方块对应四个展台。未解锁的变暗、缺货的压暗、售出时高亮脉冲。

## 分层落位

```text
src/
├── framework/hgf/             框架拷贝（不许手改）
│   ├── core/ app/ platform/   引擎无关
│   ├── render-three/          three-runtime · three-input · three-fallback
│   └── ui-react/              three-host · hooks · runtime-store
├── app/game.ts                单例装配（runtime + 存档 + store 绑定）
├── game/
│   ├── data/game-data.ts      数值表
│   ├── domain/shop-state.ts   玩法规则
│   ├── scene/shop-scene.ts    3D 场景
│   └── save-wiring.ts         存档接线
└── ui/                        ShopPanel · ShopView · Toast
```

与 `ui_flat` 的差异只有三处：

| | `ui_flat` | `three_ui` |
|---|---|---|
| 渲染 | Phaser 画布 | Three 画布 + DOM |
| UI | RexUI（canvas 内） | React DOM |
| 状态订阅 | `GameShell` 手动 refresh | Zustand `bindRuntime` |

`core / app / platform` **完全共用**——这正是分层要的效果。

## 验收结果

| 检查项 | 结果 |
|---|---|
| 开档：金币正确 | ✅ |
| 开档：4 个展台就绪 | ✅ |
| WebGL 上下文唯一（StrictMode 未泄漏） | ✅ |
| DOM 面板进货生效 | ✅ |
| 进货扣金币 | ✅ |
| tick 产生销售 | ✅ |
| **3D 拾取：点方块可进货** | ✅ |
| **DOM 面板不穿透到 3D** | ✅ |
| 升级按钮状态正确 | ✅ |
| 面板可收起/展开 | ✅ |
| 存档已落盘 | ✅ |
| 刷新后恢复进度（含离线收益） | ✅ |
| 恢复后 3D 场景重建 | ✅ |

跑法：

```bash
cd templates/three_ui
npx vite --port 5194
node scripts/verify.cjs
```

## 体积

```text
dist/index-*.js    385.14 kB (gzip 127.02 kB)   ← 业务 + React + Motion + Zustand
dist/three-*.js    522.82 kB (gzip 129.84 kB)
dist/react-*.js     12.46 kB (gzip   4.37 kB)
dist/index-*.css    19.11 kB (gzip   4.29 kB)
```

对比 `ui_flat`：没有 Phaser（省 381 KB gzip），但业务 chunk 从 8.6 KB 涨到 127 KB——
大头是 **Motion + Zustand + React 组件代码**。

> 如果某款游戏的面板很简单，去掉 Motion 能省约 50 KB gzip（见 docs/05）。

## 本轮踩的坑

### 1. StrictMode 把模块级单例的订阅断掉了（最严重）

一开始把 `binding.dispose()` 写进组件的 `useEffect` cleanup：

```tsx
useEffect(() => {
    /* 启动 */
    return () => game.stop();   // ← 里面调了 binding.dispose()
}, []);
```

StrictMode 会 mount → unmount → mount。第一次 unmount 就把 runtime → store 的订阅断了，
第二次挂载后 **UI 再也收不到状态更新**。

表现极具迷惑性：

- 点「进货」按钮，`console.log` 里能看到点击事件触发
- 但库存纹丝不动
- 而**存档里却已经写入了正确的值**（因为存档读的是 runtime，不是 store）

**修法**：把生命周期拆成两段。

```ts
stopSession(): void    // 只停定时器，不动 store → 组件 cleanup 调它
destroy(): void        // 解绑 store → 只在页面卸载/测试清理时调
```

### 2. `bindRuntime` 的泛型太死

```ts
// ❌ 具体类型的 runtime 传不进去（toSnapshot 是逆变位置）
function bindRuntime<T extends object>(runtime: GameRuntime<GameStateLike, T>)

// ✅
function bindRuntime<TState extends GameStateLike, T extends object>(
    runtime: GameRuntime<TState, T>,
)
```

同类问题也出现在 `RuntimeContext` 上。最终改成传一个**窄接口** `RuntimeHandle`：

```ts
export type RuntimeHandle = {
    dispatch(command: GameCommand): ActionResult;
    notify(text: string): void;
};
```

UI 本来就不该拿到完整的 runtime，这个收窄顺带把纪律落到了类型上。

### 3. Three 材质被高光冲白

`MeshStandardMaterial` 默认 `roughness: 0.4 / metalness: 0.08`，
配合 `HemisphereLight(1.15) + DirectionalLight(1.5)`，浅色商品直接过曝成白色，
看起来像"颜色配置没生效"。

**修法**：`roughness: 0.85 / metalness: 0.02`，并把光强降到 `0.75 / 1.15`。

### 4. Tailwind `@theme` 的类名要带前缀

```css
@theme { --color-shop-panel: #131b26; }
```

生成的是 `bg-shop-panel`（`--color-` 前缀被吃掉）。
写成 `bg-panel` 会静默失效——没有 CSS、也没有报错。

## 与 `ui_flat` 共用的东西

这些没变，说明框架层确实与引擎无关：

- `GameRuntime` / `GameStore` / `TypedEmitter`
- `Clock`（50ms 钳制 + 离线结算）
- `SaveService`（四键正交 + 迁移失败备份）
- `formatNumber` / `i18n` / `textGuard`
- `AdsPort` / `IapPort` / `RewardGate` / `deliverOnce`
- 存档闭环的验证口径

## 下一步

Phase 3：Factory 自动化工具。

- `tools/new-game.mjs`：复制模板 + 拷框架 + 写 lock + 生成 AGENTS.md
- `tools/hgf-sync.mjs` / `hgf-release.mjs`：同步与漂移检测
- `tools/validate-architecture.mjs`：用 dependency-cruiser 钉死依赖方向
