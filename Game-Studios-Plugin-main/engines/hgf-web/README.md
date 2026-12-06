# HGF-Web Engine

HGF（H5 Game Factory）作为 Game Studios Plugin 的一等 Web/H5 引擎通道。

Vite + TypeScript + Phaser 4 / Three.js / React 19 的 H5 小游戏工厂运行时与工具链，
从 `h5-game-factory` 整体迁入，作为 plugin 内置 engine lane。

## 目录

| 路径 | 内容 |
|---|---|
| `framework/hgf/` | HGF 运行时框架（状态、tick、命令、存档、平台、UI 绑定）|
| `templates/` | 四个模板：`ui_flat` / `text_idle` / `three_ui` / `three_wave` |
| `tools/` | new-game / hgf-sync / hgf-release / i18n-check / i18n-lint / validate-architecture |
| `docs/` | 框架方案、模板实测、工具链等工厂文档 |
| `tsconfig.base.json` | new-game 生成项目时随项目复制 |

## 建新项目

```bash
node engines/hgf-web/tools/new-game.mjs \
  --template <ui_flat|text_idle|three_ui|three_wave> \
  --out <目录> --name "游戏名"
cd <目录> && npm install
```

> 模板已排除 `node_modules` / `dist` / `shots`，所以新项目必须先 `npm install`。

## 验证（项目内）

```bash
npx vitest run
node scripts/verify.cjs
npx vite build
```

## 引擎通道接线状态（TODO）

脚手架已落地，但**尚未接入 plugin 的 workflow skills**：

- [ ] `/setup-engine` 增加 HGF-Web 选项（含模板选择 + 调用 new-game）
- [ ] `/smoke-check` 增加 HGF-Web 测试分支（vitest + verify.cjs + vite build）
- [ ] `workflow-catalog.yaml` 增加 HGF-Web 引擎条目
- [ ] 去掉 `tools/new-game.mjs` 的 `--ccgs` 分支（CCGS 已弃用，`ccgs-sync.mjs` 未随迁）
- [ ] 修正 `tools/new-game.mjs` 生成 AGENTS.md 时的 docs 路径引用（`工厂里的 docs/...` → plugin 内路径）

## 规则与参考

- 硬规则：`rules/hgf-web/`
- 引擎参考：`docs/engine-reference/hgf-web/`
