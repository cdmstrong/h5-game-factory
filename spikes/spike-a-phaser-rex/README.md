# Spike A · Phaser 4 + RexUI 兼容性验证

跑通它，才有资格写 `ui_flat` 模板。跑不通，就先改选型，不要往前推。

## 这个 Spike 要回答的 6 个问题

| # | 问题 | 怎么算通过 |
|---|---|---|
| 1 | `phaser4-rex-plugins@4.2.0` 能否在 `phaser@4.2.1` 下注入 `scene.rexUI` | `scene.rexUI.add` 存在且方法数 > 0 |
| 2 | 8 个必需组件能否实例化 | Button / Tabs / ScrollablePanel / TextInput / Dialog /（Toast 用 Phaser Text 代替）/ Sizer / Label 均创建成功 |
| 3 | 中文字体在 canvas 里是否正常 | 中文 Text 宽度合理，无豆腐块 |
| 4 | 触摸/点击是否可用 | 点按钮能触发 `click` 回调 |
| 5 | FIT + 安全区下是否点偏 | 按钮点击位置与视觉一致，letterbox 区外点击不误触 |
| 6 | 构建产物多大 | `pnpm build` 成功，能读出 gzip 后的 JS 体积 |

另外顺带记录（不阻塞）：

- TS 类型是否需要 `any` 兜底（RexUI 是否自带 d.ts）
- Phaser 4 的 `renderer.type` 常量是否还是 `Phaser.WEBGL`
- `document.fonts.check` 对本地 OTF 是否可靠

## 跑起来

```bash
pnpm install
pnpm dev          # http://127.0.0.1:5191
pnpm build        # tsc --noEmit && vite build
```

页面左上角是结果条；底部日志区会打印每个 probe 的结论；
任意 probe 失败时，整屏会铺一层红色错误面板，直接列出失败的组件和报错。

结果同时挂在 `window.__SPIKE_A__` 上，便于无头浏览器读取：

```ts
{
  version: string,
  renderer: number,
  probes: { name: string; ok: boolean; detail: string }[]
}
```

## 结论怎么写

验证完把结果填到 `docs/03-RexUI兼容性.md`，格式：

```text
| 组件 | Phaser 4.2.1 | 备注 |
|---|---|---|
| Button | ✅ / ❌ | 用了什么替代 |
```

同时更新 `docs/00-框架方案.md` 的「待验证清单」，把已验证项划掉。

## 已知的风险点

- **RexUI 是 scene 插件，不是 import 类。** 页面里 `this.rexUI` 靠 Phaser 插件注入，
  所以工厂的 `ui-rex` 适配层必须先确认注入成功，否则所有组件都会报同一个错。
- **RexUI 的 add 工厂方法名与 Phaser 3 版本不完全一致。** 例如 `tabPages` vs `tabs`、
  `textInput` vs `inputText`，命名以实际包为准，本 Spike 就是来摸这个的。
- **不要用 `phaser3-rex-plugins`。** 它不是 Phaser 4 的包，装上去大概率能 import 但运行时炸。
- **RexUI 的第三方依赖很重**（graphology / dagre / i18next / papaparse / mustache / js-yaml），
  Spike 里要记录它们是否被打进最终 bundle、能否 tree-shake 掉。

## 目录

```text
index.html            容器、字体、日志区、错误面板
src/main.ts           Phaser 配置（720×1280 / FIT / WebGL）
src/scenes/probe-scene.ts   全部 probe
src/ui/probe.ts       probe 记录器
public/fonts/         NotoSansSC Regular/Bold（与 gf-factory 同源）
```
