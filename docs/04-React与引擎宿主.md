# 04 · React 与引擎宿主（Phaser / Three）

> 状态：**Spike B 已通过（2026-11-26）**。
> React 19 + StrictMode 下 Phaser 与 Three 的创建/销毁都是干净的。
> 详细记录见 `spikes/spike-b-react-three/RESULTS.md`。

## 结论

React 19 作为**外壳**没问题，可以按官方 `template-react-ts` 的结构做，
但官方 demo 有三处不能直接照搬到工厂：

| 官方写法 | 问题 | 工厂写法 |
|---|---|---|
| `App.tsx` 里 `phaserRef.current.scene.changeScene()` | UI 直接调场景方法，耦合到引擎 | `dispatch(command)` → 状态 → 场景订阅 |
| `scene.moveLogo()` / 组件里 `Phaser.Math.Between(...)` | 引擎 API 泄漏到 UI 层 | 引擎细节留在 `render-*` 内 |
| `EventBus = new Events.EventEmitter()` | `any` 通道，事件名写错不报错 | 带类型的 `HGFEvents` 表 |

## 宿主组件契约

每个引擎宿主组件必须满足：

```text
1. 容器 div 由 React 提供，引擎只往里塞 canvas
2. useEffect 里创建，cleanup 里销毁 —— 成对出现
3. 不在 render 期做副作用
4. 不把 scene / renderer 实例暴露给兄弟组件
5. 尺寸用 ResizeObserver，不用 window.resize
```

### Phaser 宿主

```tsx
useEffect(() => {
    const game = startPhaserGame(container);
    return () => game.destroy(true);
}, []);
```

`destroy(true)` 的 `true` 是 `removeCanvas`，**必须传**，否则 canvas 会留在 DOM 里。

### Three 宿主

```tsx
useEffect(() => {
    const runtime = createThreeRuntime(container);
    return () => runtime.dispose();
}, []);
```

`dispose()` 必须做到四件事：

```ts
scene.traverse((obj) => {
    mesh.geometry?.dispose();
    // material 可能是数组
    Array.isArray(mesh.material)
        ? mesh.material.forEach((m) => m.dispose())
        : mesh.material?.dispose();
});
scene.clear();
renderer.dispose();
renderer.domElement.remove();
```

只调 `renderer.dispose()` 不释放 geometry/material，来回切几次会吃满显存。

## StrictMode

**实测：React 19 StrictMode 下不会重复挂载**，只要 cleanup 正确。

两种模式下（`?nostrict` 可关闭）实测都是：

```text
容器内 canvas：1 个
WebGL 上下文：1 个
模式往返切换后：不累积
```

不需要为了 StrictMode 关掉它。反过来说，**StrictMode 是个免费的泄漏检测器**——
如果组件在 StrictMode 下出现两个 canvas，说明 cleanup 写漏了。

## 一屏一个渲染上下文

Spike B 里 `Three + DOM` 和 `Phaser + React` 是**互斥切换**的，不同时挂载。
这条要继续保持：

| 场景 | 允许同屏的上下文数 |
|---|---|
| 形态 1（纯 2D） | 1（Phaser） |
| 形态 3/4（Three + DOM） | 1（Three） |
| 形态 5（纯 DOM） | 0 |
| 形态 2（双 canvas） | 2，**必须单独验证** |

同屏两个渲染上下文会带来两个 rAF、两套输入、两份显存，
不是"多挂一个就行"，需要 `InputRouter` 与统一时钟（见 `00-框架方案.md` §7）。

## 主循环所有权

Spike B 里 Three 自己持有 rAF，因为这一屏没有 Phaser。
工厂里按形态分配：

| 形态 | 主循环 |
|---|---|
| 1 / 2 | Phaser `game.loop` |
| 3 / 4 | `three-runtime` 内部 rAF |
| 5 | `core/frame-loop.ts` |

同屏只有一个，任何时候都不允许出现第二个 `requestAnimationFrame` 循环。

## 按形态懒加载引擎（实测省 381 KB gzip）

Spike B 第一版把两个宿主都静态 import：

```tsx
import { PhaserHost } from './ui/PhaserHost';   // ❌
```

结果 Rollup 把 `phaser`（gzip 381 KB）算进首屏依赖图——形态 3 的用户根本用不到它。

改成懒加载之后：

```tsx
const PhaserHost = lazy(() =>
    import('./ui/PhaserHost').then((m) => ({ default: m.PhaserHost })),
);
```

| | 首屏 chunk | gzip 合计 |
|---|---|---|
| 静态导入 | index + react + three + **phaser** | 585 KB |
| 懒加载 | index + react + three | **204 KB** |

**规则**：不属于当前形态的引擎一律 `React.lazy`。
`ui_flat` 不许加载 Three，`three_ui` 不许加载 Phaser，`text_idle` 两个都不许。

## 字体检测（容易假阴性）

这一条和引擎无关，但每个模板都会踩：

```ts
// ❌ 常常得到 false
await document.fonts.ready;
document.fonts.check('16px "Noto Sans SC"');

// ✅
await document.fonts.load('700 16px "Noto Sans SC"', '永测中文');
await document.fonts.load('400 16px "Noto Sans SC"', '永测中文');
await document.fonts.ready;
document.fonts.check('700 16px "Noto Sans SC"', '永测中文');
```

原因：`fonts.ready` 只等**已经开始加载**的字体；
没渲染过中文时 `@font-face` 一直是 `unloaded`，`check()` 首次同步返回 `false`。

工厂的 `font-check.mjs` 与 capture 脚本都必须走 `fonts.load()`。

## 面板层的取舍

Spike B 用的是纯 React DOM 面板，没有引入任何 UI 库。

**建议保持**：形态 3/4/5 的界面就是普通 DOM + CSS，
不需要组件库就能覆盖经营类游戏的面板需求（按钮、标签页、列表、弹窗）。
引入组件库的收益要到几十个页面才看得出来，那时再换也不迟。

## 复现

```bash
cd spikes/spike-b-react-three
pnpm dev --port 5192
node scripts/verify.cjs          # strict 与 nostrict 各跑一遍
```

页面底部切换 `Three + DOM` / `Phaser + React` 可人工对比两种形态。
