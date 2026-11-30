# Spike C · 双 canvas 输入路由 · 运行记录

## 2026-11-27

```text
环境：macOS / Chrome (playwright channel=chrome) / 720×1280 DPR=1
依赖：phaser 4.2.1 · three 0.187.0
结果：7/7 通过
```

### 验证矩阵

| 检查项 | 结果 |
|---|---|
| 双 canvas 就绪（Three z0 + Phaser z1 透明） | ✅ |
| Three 层 pointer-events:none | ✅ |
| 3D 拾取：蓝方块（经 Phaser 转发） | ✅ |
| 3D 拾取：琥珀方块 | ✅ |
| 3D 空白不误报 | ✅ |
| HUD 按钮独立响应 | ✅ |
| 双上下文无丢失 | ✅ |

### 关键结论（进入 mix_canvas 模板的前提）

1. **双 WebGL 上下文稳定共存**。渲染循环只跑 Phaser 的；
   Three 只在 Phaser 的 `scene.update` 里被驱动。上下文丢失为 0。
2. **输入路由用「Phaser 全收 + 主动转发」**：Three canvas `pointer-events:none`，
   Phaser 的拾取区把 `pointer.x/y`（**设计坐标**）映射成 NDC 后调用 `three.pickAt()`。
   修复前点琥珀方块命中的是蓝方块——旧坐标换算没对齐。
3. **合成**：Phaser `transparent: true` + `backgroundColor: undefined`，
   Three 在下层画不透明背景。层级用 CSS z-index 0/1。

### 本 Spike 的新坑（已进 docs/09）

**`Vector3.project(camera)` 不更新相机矩阵。**
`raycaster.setFromCamera()` 内部会 update；`project()` 不会。
所以任何「手动投影」（拾取辅助、世界坐标→屏幕坐标、小地图标记）
都必须先 `camera.updateMatrixWorld()`，否则拿到的是单位矩阵的投影——
本例中输出 x=-3.58（完全越界）且永远不变。

### 坐标链（定稿）

```text
Phaser pointer.x/y（设计坐标 0..720 / 0..1280）
  → ndcX = x / 720 * 2 - 1
  → ndcY = -(y / 1280 * 2 - 1)
  → three.pickAt(ndcX, ndcY)
```

不需要碰 `clientX`（那要自己扣 letterbox），也不需要知道 canvas 的 CSS rect。

### 复现

```bash
cd spikes/spike-c-dual-canvas
npx vite --port 5195
node scripts/verify.cjs
```
