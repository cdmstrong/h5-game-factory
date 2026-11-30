# Spike B · 运行记录

## 2026-11-26 首轮

```text
环境：macOS / Node 22.22.2 / Chrome (playwright channel=chrome)
依赖：phaser 4.2.1 · react 19.3.1 · three 0.187.0 · vite 6.3.5 · typescript 5.7.3
命令：pnpm dev + node scripts/verify.cjs
结果：两种场景全部通过
```

### 验证矩阵

| 项 | StrictMode on | StrictMode off | 备注 |
|---|---|---|---|
| React 根挂载 | ✅ | ✅ | |
| 中文字体（load 之后） | ✅ | ✅ | 400/700 均 loaded |
| Three runtime 创建 | ✅ | ✅ | canvas 1280×800 |
| Three 容器内 canvas 数 | ✅ 1 个 | ✅ 1 个 | **StrictMode 未重复挂载** |
| WebGL 上下文数 | ✅ 1 个 | ✅ 1 个 | 无泄漏 |
| Three dispose 后 canvas 移除 | ✅ 0 残留 | ✅ 0 残留 | |
| DOM 面板按钮 | ✅ | ✅ | coins 10 → 12 |
| Three 射线拾取 | ✅ | ✅ | 点中 clickable-box |
| 切到 Phaser：Three canvas 移除 | ✅ 0 个 | ✅ 0 个 | |
| Phaser canvas 数量 | ✅ 1 个 | ✅ 1 个 | |
| 切换后 WebGL 无累积 | ✅ 1 个 | ✅ 1 个 | |
| 切回 Three 恢复 | ✅ | ✅ | three=1 phaser=0 |

### 关键结论

**1. React 19 StrictMode 不会导致 Phaser/Three 重复创建**，前提是 cleanup 里真的销毁：

```ts
return () => {
    gameRef.current?.destroy(true);   // Phaser
    runtime.dispose();                // Three
};
```

两个宿主组件都用了 `useEffect` + cleanup，StrictMode 的 mount→unmount→mount
之后容器内仍只有 1 个 canvas、1 个 WebGL 上下文。

**2. 模式切换（卸载 → 重建）能干净回收。**
Three → Phaser → Three 往返一次后，canvas 数与 WebGL 上下文数都不累积。
这条是形态 3 能否做"3D 主城 / 2D 页面"切换的前提。

**3. 字体检测不能用 `document.fonts.ready` 单独判断。**

```text
document.fonts.ready            不会加载未被使用的 @font-face
fonts.check()                   首次调用同步返回 false（异步触发加载）
正确做法                          fonts.load(...) → await → check()
```

第一版就是这么翻车的：`ready` 已 resolve，但两个 face 都是 `unloaded`。

**4. Three 的 dispose 必须显式遍历释放。**

```ts
scene.traverse((obj) => {
    mesh.geometry?.dispose();
    material?.dispose();       // 注意 material 可能是数组
});
scene.clear();
renderer.dispose();
renderer.domElement.remove();
```

只 `renderer.dispose()` 不释放 geometry/material，来回切几次就会吃满显存。

### 踩到的坑

1. **字体检测假阴性** —— 见上，必须 `fonts.load()` 后再 `check()`。
2. **`useEffect` 里读容器尺寸** —— 首帧 `clientWidth` 可能为 0（父元素还没布局），
   需要 `|| fallback` 兜底，并用 `ResizeObserver` 而不是 `window.resize`。
3. **Two rAF 冲突** —— Three 自己持有主循环时，Phaser 若也启动就会有两个 rAF。
   本次通过"两种模式不同时挂载"回避；形态 2 必须正式解决（见框架方案 §7.1）。

### 体积

```text
（本次未单独测 chunk，构建时 manualChunks 已把 phaser / three / react 拆开）
```

### 体积（关键发现）

**第一版：静态导入两个宿主**

```text
dist/index-*.js     222.11 kB (gzip  70.43 kB)
dist/react-*.js      12.35 kB (gzip   4.34 kB)
dist/three-*.js     521.38 kB (gzip 129.33 kB)
dist/phaser-*.js  1,684.94 kB (gzip 381.35 kB)
首屏加载：index + react + three + **phaser**
```

**第二版：PhaserHost 用 `React.lazy` 懒加载**

```text
dist/index-*.js         221.34 kB (gzip  70.30 kB)
dist/react-*.js          12.35 kB (gzip   4.34 kB)
dist/three-*.js         521.38 kB (gzip 129.33 kB)
dist/phaser-*.js      1,684.94 kB (gzip 381.35 kB)
dist/PhaserHost-*.js      2.60 kB (gzip   1.45 kB)
首屏加载：index + react + three        ← phaser 不再进首屏
```

**结论：省下 381 KB gzip 的首屏体积。**

这条要写进工厂规则：**不属于当前形态的引擎必须 `React.lazy` 动态导入**，
否则 Rollup 会把它算进首屏依赖图，哪怕用户永远不会切过去。

## 结论

**形态 3（Three + DOM）可以进入实现。** React 19 + StrictMode 与三个引擎共存没有问题，
前提是宿主组件严格成对地创建/销毁，并且不要在同屏跑两个渲染上下文。

下一轮可做：

- 把宿主组件抽成工厂的 `ui-react/game-host.tsx` + `render-three/three-runtime.ts`
- 加 WebGL context 丢失后的重建（当前只捕获事件，没做恢复）
- 测 Three 场景切换时的显存占用（`renderer.info.memory`）

---

## 2026-11-27 第二轮：加入 Tailwind / Motion / Zustand

```text
附加依赖：tailwindcss 4.3.5 · @tailwindcss/vite 4.3.5
          motion 14.14.0 · zustand 5.1.0
结果：12 项检查全部仍通过
```

### 改动

- `index.html` 里的 `<style>` 全部删除，样式迁到 `src/index.css`
- 改用 `@import 'tailwindcss'` + `@theme` 定义 token（`--color-hgf-*`）
- `GamePanel` 从内联 style 改成 Tailwind 语义类
- 面板状态从 props 改为 Zustand 订阅（`useUiStore`）
- 标签页切换与数字变化用 Motion `AnimatePresence` + `motion.div`

### 体积

```text
加 Tailwind 前      index gzip  70.17 KB · CSS 0
加 Tailwind 后      index gzip  70.30 KB · CSS 3.24 KB
再加 Motion+Zustand index gzip 120.83 KB · CSS 3.30 KB
```

**+50 KB 几乎全部来自 Motion**，Zustand 可忽略。

### 结论

四个库可以在同一屏共存，且不影响引擎宿主：
- 宿主组件不接收 props（拾取结果写 store），切模式时不会因父组件重渲染而重建
- Tailwind 只作用 DOM，不碰 canvas
- Motion 只做面板过渡，不包引擎宿主

取舍与启用条件见 `docs/05-前端基础库选型.md`。
