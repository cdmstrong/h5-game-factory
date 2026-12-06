# 03 · RexUI 兼容性（Phaser 4）

> 状态：**Spike A 已通过（2026-11-26）**。13/13 项通过，可以进入 Phase 1。
> 详细实测记录见 `spikes/spike-a-phaser-rex/RESULTS.md`。

## 结论

`phaser4-rex-plugins@4.2.0` 在 `phaser@4.2.1` 下**可用**，界面所需的
sizer / label / buttons / tabPages / scrollablePanel / inputText / dialog / toast
全部实测通过。

但它有 10 个"能装上但用不对"的坑，工厂必须在 `ui-rex` 适配层里封掉。

## 版本事实

| 包 | 版本 | 说明 |
|---|---|---|
| `phaser` | 4.2.1（latest） | 官方 `template-react-ts` 锁 4.0.0 |
| `phaser4-rex-plugins` | 4.2.0 | 独立包，**不是** `phaser3-rex-plugins` 的升级 |
| `phaser3-rex-plugins` | 1.80.20 | 旧线，仅 Phaser 3，不要用 |

`phaser4-rex-plugins` **没有 `main` / `types` / `exports` 字段**，必须显式 import：

```ts
import UIPlugin from 'phaser4-rex-plugins/dist/rexuiplugin.esm.js';
```

并自己写类型声明（见 `spikes/spike-a-phaser-rex/src/types/phaser4-rex-plugins.d.ts`）。

## 实测结果

| 组件 | 结果 | 备注 |
|---|---|---|
| sizer | ✅ | 布局基座 |
| label | ✅ | 中文正常 |
| buttons | ✅ | 成组按钮；单按钮建议原生 `setInteractive` |
| tabPages | ✅ | 需 `addPage(key, tabGO, pageGO)` |
| scrollablePanel | ✅ | child 必须是 Sizer |
| inputText | ✅ | 真实 DOM input |
| dialog | ✅ | |
| toast | ✅ | `showMessage()` |

体积：RexUI 打进主 chunk，gzip 约 **233 KB**（graphology / dagre 已 tree-shake 掉）。

## 必须遵守的 10 条

### 1. 没有 `add.button`

```ts
// ❌ 不存在
this.rexUI.add.button({...})

// ✅ 单按钮
const btn = this.add.text(...).setInteractive({ useHandCursor: true });
btn.on('pointerup', handler);

// ✅ 成组
this.rexUI.add.buttons({ buttons: [btn1, btn2] });
```

### 2. 工厂方法在 prototype 上（114 个）

`Object.keys(scene.rexUI.add)` 只返回 1 个。要数就沿原型链收集。

### 3. 工厂方法必须绑定 `this`

```ts
// ❌ Cannot read properties of undefined (reading 'scene')
add[method](config);

// ✅
add[method].call(add, config);
```

工厂内部依赖 `this.scene` 做 `add.existing()`。

### 4. Sizer 默认 `origin: 0.5`

x/y 是**中心点**。工厂统一给 `origin: 0`，按左上角思考。

例外：`inputText`（DOMElement）**忽略 origin**，仍按中心定位，坐标要自己换算。

### 5. 创建后必须显式 `layout()`

不调的话组件停在 `1×1`、子对象全在 `(0,0)`，视觉上像"全叠在左上角"，
很容易误判成坐标写错。**`addPage()` / `addButton()` 之后要再布局一次。**

```ts
const comp = add.dialog(config);
comp.layout();               // 第一次
comp.addPage(...);           // 改布局
comp.layout();               // 再来一次
```

### 6. `tabPages` 的 tabs 必须是 GameObject

```ts
// ❌ 只得到空白条
add.tabPages({ tabs: { tabs: [{ label: '经营' }] } })

// ✅
const tabPages = add.tabPages({ ... });
tabPages.addPage('key', tabGameObject, pageGameObject);
tabPages.layout();
tabPages.swapPage(0);
```

### 7. `scrollablePanel` 的 child 必须是 Sizer

传裸 `Container` 时 `ScrollableBlock` 读不到 `child.rexSizer`，
高度算作 0，mask 也是 0 高，**内容被全部裁掉**（表现为空白面板）。

```ts
// ✅
const content = add.sizer({ width: 568, orientation: 'y', align: 'left' });
rows.forEach((r) => content.add(r, { align: 'left' }));
content.layout();

add.scrollablePanel({
  panel: { child: content, mask: { padding: 1 } },
  ...
});
```

### 8. `inputText` 需要 `dom.createContainer`

```ts
new Phaser.Game({
  dom: { createContainer: true },   // 缺了会抛 "No DOM Container set in game config"
  ...
});
```

它是真实 `<input>`，样式走 CSS 属性（`fontSize` / `color` / `backgroundColor` /
`paddingLeft`…），不是 Phaser 的 TextStyle。

### 9. `inputText` 忽略 origin

实测 `x: 60` 渲染在 `-138`（偏了 `-w/2 + padding`）。
给中心点坐标，或先 `setOrigin(0)` 再定位。

### 10. 别把私有方法命名为 `create`

会覆盖 `Scene.create()`，Phaser 调用时不传参，
报 `method.slice is not a function` 这种完全对不上号的错。

## 工厂侧的封装要求

### 页面不直接 import RexUI

```text
页面 → this.ui.button()/modal()/scrollPanel()/list()/tabs()/input()
          ↓
      ui-rex/rex-ui-adapter.ts
          ↓
      phaser4-rex-plugins
```

适配层内部负责：绑定 `this`、补 `layout()`、把 `origin: 0` 统一成左上角语义、
把 `inputText` 的中心坐标换算掉、把 tabPages 的三段式 API 包成一个 `tabs([{key,label,page}])`。

### 不把 RexUI 当布局系统

Sizer 只用于组件内部；页面骨架仍走 `GameShell` + `BasePage`（锚点 + 流式 y 游标）。
否则换皮时要在两套布局模型之间来回翻译。

### 类型自己持有

包里没有 `.d.ts` 入口。适配层导出自己的接口，不泄露 RexUI 类型。

### React 侧不用 RexUI

形态 3/4/5 的界面是 React DOM。

## 体积

```text
index-*.js     935 KB (gzip 233 KB)   ← 含 RexUI
phaser-*.js  1,685 KB (gzip 382 KB)
```

`graphology` / `dagre` / `i18next` 等依赖已确认没有进入 bundle。

**Phase 1 要做**：给 RexUI 单独拆 chunk，确认首屏只加载用到的组件；
如果拆不掉，就在模板里接受这个 233 KB 并写进体积预算。

## 复现

```bash
cd spikes/spike-a-phaser-rex
pnpm dev                                   # http://127.0.0.1:5191
node scripts/verify.cjs                    # 无头验证 + 截图
npx vite build                             # 体积
```

页面底部日志逐条打印 probe；失败项铺红整屏并列出原因。
