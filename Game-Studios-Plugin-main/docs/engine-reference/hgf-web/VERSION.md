# HGF-Web Engine Reference — VERSION

- **Engine**: HGF-Web（Vite + TypeScript + Phaser 4 / Three.js / React 19）
- **HGF runtime version**: 0.1.0
- **Last verified**: 2026-12-05
- **Knowledge source**: LOCAL — 不是 WebSearch。

## 与 Godot/Unity/Unreal 引擎参考的关键差异

Godot/Unity/Unreal 的 `engine-reference/` 由 `/setup-engine` 通过 WebSearch 抓取，
因为它们的版本会超出模型训练数据。

HGF-Web 是 plugin 自带的本地运行时，它的"最新 API"**永远等于
`engines/hgf-web/framework/` 里的代码**。因此：

- **禁止**从 WebSearch 猜测 HGF API、版本、或"最佳实践"。
- 需要确认 API 时，直接读 `engines/hgf-web/framework/hgf/` 源码。
- 需要确认硬规则时，读 `rules/hgf-web/*.md`。
- 需要确认形态判断/模板结论时，读 `engines/hgf-web/docs/`。
