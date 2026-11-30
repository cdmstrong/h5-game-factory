# Spike A · 运行记录

## 2026-11-26 首轮

```text
环境：macOS / Node 22.22.2 / pnpm 10.33.0 / Chrome (playwright channel=chrome)
依赖：phaser 4.2.1 · phaser4-rex-plugins 4.2.0 · vite 6.3.5 · typescript 5.7.3
命令：pnpm dev + node scripts/verify.cjs
结果：13 通过 / 0 失败，点击链路命中
```

### 组件实测

| 组件 | 结果 | 实测尺寸 | 备注 |
|---|---|---|---|
| sizer | ✅ | 600×56 | 布局基座可用 |
| label | ✅ | 600×60 | 中文正常 |
| buttons | ✅ | 400×48 | 组件可用；点击建议用原生 setInteractive |
| tabPages | ✅ | 600×170 | 必须 `addPage(key, tabGO, pageGO)` + 重新 layout |
| scrollablePanel | ✅ | 600×190 | 内容必须是 Sizer，裸 Container 高度算 0 |
| inputText | ✅ | 416×52 | 真实 DOM input，忽略 origin |
| dialog | ✅ | 600×180 | 可用 |
| toast | ✅ | 600×52 | `showMessage()` 正常 |
| 中文 Text | ✅ | 270px 宽 | 字体加载正常（fonts: ok） |

### 体积

```text
dist/assets/index-*.js      935.25 kB (gzip 232.75 kB)   ← RexUI 在这里
dist/assets/phaser-*.js   1,685.30 kB (gzip 381.52 kB)
```

tree-shake 有效：`graphology` / `dagre` 没有进 bundle（grep 结果为 0）。

### 踩到的坑（全部已修，全部要写进工厂）

1. **没有 `add.button`** —— Phaser 4 版 RexUI 只有 `add.buttons`。
   单按钮用 `Text.setInteractive()`；只有成组按钮才用 `buttons`。
2. **工厂方法在 prototype 上** —— `Object.keys(scene.rexUI.add)` 只返回 1 个，
   实际有 **114 个**。要沿原型链收集。
3. **工厂方法会丢 `this.scene`** —— 必须 `fn.call(add, config)`，
   直接 `add[method](config)` 会报 `Cannot read properties of undefined (reading 'scene')`。
4. **Sizer 默认 `origin: 0.5`** —— x/y 是中心点。当左上角用，所有组件整体偏移。
5. **必须显式 `layout()`** —— 组件创建后不会自动布局，
   停在 `1×1` 且子对象全在 `(0,0)`，看起来像"全叠在左上角"。
   `addPage()` / `addButton()` 之后还要**再布局一次**。
6. **`tabPages` 的 tabs 不是数组配置** —— 必须传真正的 GameObject，
   并用 `addPage(key, tab, page)` 添加，否则只得到一个空白条。
7. **`scrollablePanel` 的 child 必须是 Sizer** —— 传裸 Container 时
   `ScrollableBlock` 读不到 `child.rexSizer`，高度算 0，mask 也是 0 高，内容被全部裁掉。
8. **`inputText` 依赖 `dom.createContainer: true`** —— 否则抛
   `No DOM Container set in game config`。
9. **`inputText` 的 origin 不生效** —— 它是 DOMElement，按中心定位，
   给左上角坐标会偏 `-w/2`。
10. **不要把私有方法命名为 `create`** —— 会覆盖 `Scene.create()`，
    Phaser 调用时无参数，导致 `method.slice is not a function`。

### 结论

**可以进入 Phase 1。** 所有界面必需的组件都可用，代价是必须经过一层适配：

- 上述 5/6/7/8/9 五条都是"能用但必须按对的姿势用"，
  正是 `ui-rex` 适配层要封掉的东西；
- 体积上 RexUI 占 gzip 约 233 KB（其中大头是框架代码而非用到的组件），
  首屏可接受，但值得单独分包。

下一轮可做的优化：把 `phaser4-rex-plugins` 单独拆 chunk，
确认首屏只加载用到的组件。
