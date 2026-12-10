# render-babylon · Babylon 渲染基座

形态 3/4 的第三个渲染后端。**只放引擎适配，不放游戏场景。**

```text
babylon-runtime.ts      Engine / Scene / Camera / 主循环 / resize / visibility / dispose
babylon-input.ts        scene.pick + 3D → 屏幕投影（自带 Culling/ray 副作用 import）
babylon-diagnostics.ts  fps / activeMeshes / textures（draw call 按需懒加载）
babylon-fallback.ts     WebGL 探测 + 降级占位
babylon-disposal.ts     只清场景内容（切关卡）、释放单个 mesh
```

## 用之前

模板必须自己装 `@babylonjs/core`（框架不代管依赖）。**必须按子路径 import**：

```ts
// ✅ 只打进用到的模块
import { Engine } from '@babylonjs/core/Engines/engine';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';

// ❌ 整个 75MB 包进产物
import { Engine } from '@babylonjs/core';
```

`vite.config.ts` 里给 Babylon 单独切一个 chunk，否则首屏被它阻塞：

```ts
build: {
    rollupOptions: { output: { manualChunks: { babylon: ['@babylonjs/core'] } } },
}
```

spike 实测：按子路径 + manualChunks 后 **1,693 KB / gzip 403 KB**。

## 三个坑（实测，别踩第二遍）

**1. 拾取要副作用 import。** 不 import `@babylonjs/core/Culling/ray`，
`scene.pick()` 仍然存在、仍然返回对象，但 `hit` 恒为 `false`——不报错、不警告。
`createPickingRay` 才会抛错。用 `createBabylonInput` 就自动带上了。

**2. 投影不能缓存。** `engine.getRenderWidth()` 在首次 resize 之前可能是 0，
投影得到 `NaN`；`scene.pick` 拿到 `NaN` 同样静默不命中。两个坑叠加的表现是
"点了没反应，控制台干净"。`projectToScreen()` 每次都实时算，并先
`scene.updateTransformMatrix()`。

**3. `StandardMaterial` 没有 `useVertexColor`。** thinInstance 的 color buffer
由材质自动乘上，不需要（也不存在）这个开关。

## 一个循环

整个页面只有 `engine.runRenderLoop` 这一个渲染循环。模板里**不许**再开
`requestAnimationFrame` 驱动 Babylon 场景，也不许在组件里自己调 `scene.render()`。

HMR 下不要用模块级单例：

```ts
if (import.meta.hot) import.meta.hot.dispose(() => runtime.dispose());
```

`runtime.dispose()` 是幂等的，StrictMode 双挂载 / 重复调用都安全。

## 边界

| 放这里 | 放模板 |
|---|---|
| Engine / Scene / 循环 / resize / dispose | 怪物怎么摆、子弹怎么飞、BOSS 怎么召唤 |
| 拾取、投影、降级探测、诊断 | HUD 长什么样、CSS 怎么排 |
| — | 波次推进、关卡数值 |

## 分层

```text
render-babylon → core / app / platform   ✅
core / app / platform → render-babylon   ❌
render-babylon → render-three            ❌（需要 WebGL 探测就复制，别跨目录）
ui-react → render-babylon                ✅（如果做 React 宿主）
```

由 `tools/validate-architecture.mjs` 机器校验。
