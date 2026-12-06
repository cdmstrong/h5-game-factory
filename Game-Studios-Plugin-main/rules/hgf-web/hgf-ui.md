---
globs: "src/ui/**,src/game/pages/**,src/game/scene/**"
paths:
  - "src/ui/**"
  - "src/game/pages/**"
  - "src/game/scene/**"
---

# HGF-Web UI / Scene Rules

表现层硬规则。适用于 HGF-Web 的 React 面板、Phaser 页面、Three 场景。

- **数字只从 `formatNumber()` 出**，不许在页面里 `value.toFixed(1) + '万'`、不手拼万/亿。
- **颜色和字号只从 `theme/tokens.ts`（或 Tailwind `@theme`）出**，不写 `0x54c2f0`、不手写字号、不手写圆角。
- **Container 的输入用独立 Rectangle**，不要在 Container 上算 hitArea 偏移——这个坑会让按钮"看着有点、点了没反应"。
- **Scene 子类的方法不能叫 `create`**，用 `make*` / `build*`（`create` 是父类生命周期钩子，覆盖会破坏初始化）。
- **`document.fonts.ready` 不能单独用来判断字体加载**，必须先 `fonts.load()` 再等 ready。
- **React 模板里，单例必须在 React 之外创建**（`src/app/game.ts`）；组件 cleanup 只调 `stopSession()`，**不许调 `destroy()`**——StrictMode 双挂载会解绑 store，表现为"点了按钮 UI 不动"。
- **Three 只有一个 rAF**（`ThreeHost` 内部）；组件里不许再开 `requestAnimationFrame`。
- **每帧读 `runtime.getSnapshot()`**，不要用 React state 驱动 3D 动画（会晚一帧）。

## 关键反面例子

```ts
// 错：页面里直接算钱、写字面色值
coinsLabel.setText(`${Math.floor(coins / 10000)}万`);
this.add.rectangle(0, 0, 100, 100, 0x54c2f0);

// 对：格式化交给 formatNumber，颜色交给 theme
coinsLabel.setText(formatNumber(coins));
this.add.rectangle(0, 0, 100, 100, tokens.colors.accent);
```
