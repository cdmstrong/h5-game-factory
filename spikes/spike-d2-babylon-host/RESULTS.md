# Spike D2 · Babylon 宿主（运行记录）

## 2026-12-09 首轮

```text
环境：macOS / Node 22.22.2 / Chrome（playwright channel=chrome，SwiftShader 软渲染）
依赖：@babylonjs/core 9.39.0 · vite 6.4.6 · typescript 5.7.3 · playwright 1.65.1
端口：5382（5191/5192/5195 被旧 spike 占，5193-5199 是模板与别的项目，5380+ 空闲）
命令：npx vite --port 5382 + node scripts/verify.cjs
结果：11/11 通过
```

### 验证矩阵（对应 docs/11-Babylon融合方案.md §3 的 9 项）

| # | 项 | 结果 | 备注 |
|---|---|---|---|
| 1 | Engine/Scene 初始化，容器内 1 个 canvas | ✅ | 1280×800 |
| 2 | 单 render loop | ✅ | `engine.runRenderLoop`，frameCount 32/秒级 |
| 3 | ResizeObserver → engine.resize() | ✅ | 1280×800 → 1024×640 后尺寸同步 |
| 4 | dispose 后无残留（连续挂卸 5 次） | ✅ | canvas=1，纹理缓存 0→0 |
| 5 | scene.pick 命中命名 mesh | ✅ | `pickable-box` |
| 6 | Vector3.Project 3D→屏幕坐标 | ✅ | 投影点 (512,246) 点击命中 |
| 7 | thinInstances + 实例颜色 | ✅ | 200 实例 |
| 8 | fps / activeMeshes / 纹理缓存 | ✅ | 51.8fps / 1 mesh / 0 texture |
| 9 | HMR 不产生第二个 Engine | ⚠️ 未实测 | 代码用 `import.meta.hot.dispose()`，需人工改文件验证 |
| + | DOM 覆盖层按钮 | ✅ | 点击不穿透 canvas，coins 10→12 |
| + | 页面无错误 | ✅ | 过滤 favicon 404 |

### 关键结论

**1. 按子路径 import 时，`scene.pick` 是"静默失败"的。**

这是 Babylon 与 Three 最大的差异。不 import `@babylonjs/core/Culling/ray`，
`scene.pick()` 照样存在、照样返回对象，但 `hit` 恒为 `false`，不抛错、不警告。

```ts
// 必须加这一行，否则拾取永远不命中
import '@babylonjs/core/Culling/ray';
```

`createPickingRay` 直接抛错（"Ray needs to be imported before as it contains a
side-effect required by your code"），但 `scene.pick` 不会。**`render-babylon/babylon-input.ts`
必须自带这个 import，并在文档里写死。**

**2. 投影不能在 mount 时算一次就缓存。**

`engine.getRenderWidth()` 在首次 resize 之前可能是 0，投影得到 `NaN`。
`scene.pick` 拿到 `NaN` 坐标同样静默返回 `hit=false`——两个坑叠加时表现为"点了没反应"。
正确做法是**按需实时算**，并先 `scene.updateTransformMatrix()`：

```ts
scene.updateTransformMatrix();
const viewport = camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight());
const p = Vector3.Project(mesh.getAbsolutePosition(), mesh.getWorldMatrix(), scene.getTransformMatrix(), viewport);
```

这与 Three 那边"投影前必须 `camera.updateMatrixWorld()`"是同一类坑（见 docs/00 §10 / Spike C）。

**3. 体积：Babylon 必须按子路径 import，且仍比 Three 大一个量级。**

```text
@babylonjs/core 按子路径 import 后：1,693 KB（gzip 403 KB）
three（three_ui 模板，含场景代码） ：约 600-700 KB（gzip 180 KB）
```

`manualChunks` 把 Babylon 单独切出来是必须的（否则首屏全阻塞）。
75MB 的 unpacked 包能压到 1.7MB 说明 tree-shaking 生效了，但**H5 手机端仍是负担**——
这条要写进 `docs/11` §10 和模板的 `vite.config.ts` 注释。

**4. `dispose()` 是干净的。**

连续挂卸 5 次后 canvas 仍为 1、纹理缓存不增长。`scene.dispose()` + `engine.dispose()`
+ `canvas.remove()` 三件套够用，不需要像 Three 那样手工 traverse 释放 geometry/material。

**5. `StandardMaterial` 没有 `useVertexColor`。**

thinInstance 的 `color` buffer 由材质自动乘上，不需要（也不存在）这个开关。
文档里不要照抄 Three 的 `InstancedMesh.setColorAt` 思路。

### 踩到的坑（工具链）

1. **端口 5198 被别的项目占用**（"绿洲建造者"在跑）。spike 改用 5382。
   正式模板选端口前先 `lsof -nP -iTCP:PORT -sTCP:LISTEN`。
2. **`camera.attachControl(canvas, false)`** 会吞掉 canvas 上的指针事件；
   如果 HUD 在 canvas 之上且需要透传，必须显式处理（本 spike 的 DOM 覆盖层自己
   `pointer-events:auto`，canvas 不受影响）。
3. **Babylon 的 `scene.pick` 用 canvas 内坐标**（clientX - rect.left），
   不是 clientX。Three 的 `Raycaster` 用 NDC，两者别混。

## 2026-12-10 · 提升到框架后复跑

宿主 / 拾取 / 投影 / 降级 / 诊断已经提升到 `framework/hgf/render-babylon/`，
本 spike 改成**直接 import 框架模块**，删掉了本地的 `src/babylon-host.ts`。
这样"spike 验过的代码"和"框架里的代码"是同一份，不存在两份实现漂移。

```text
命令：npx vite --port 5382 + node scripts/verify.cjs
结果：11/11 通过
构建：1,693.67 kB / gzip 402.64 kB（与提升前一致）
```

改造时踩到一个工具链问题（不是 Babylon 的问题）：框架文件在 vite root 之外时，
裸导入 `@babylonjs/core` 会从框架目录向上找 `node_modules` 而找不到，Vite 报 500。
解法是 `resolve.alias` 显式指到本 spike 的 `node_modules` + `server.fs.allow` 放开仓库根。
**正式模板不需要这些**——`hgf-sync` 会把框架拷进 `src/framework/hgf/`，走普通 Node 解析。

### 下一步

- 人工验第 9 项：改 `src/scene.ts` 存盘，看 `document.querySelectorAll('canvas').length` 是否仍为 1
- 建 `templates/babylon_wave/`（这一步才需要定 UI 层用原生 DOM 还是 React）
- 跑 d1（原生 DOM HUD）为 UI 层决策取证
