---
globs: "src/**,scripts/**"
paths:
  - "src/**"
  - "scripts/**"
---

# HGF-Web QA Rules

验收与提交门禁。适用于 HGF-Web 所有形态。

- **新页面必须挂进 smoke 断言**（页数 +1 + 能切过去），并补一张截图到 `shots/`。
- **提交前跑 `npx vitest run` 与 `node scripts/verify.cjs`**，红了不许提交。
- **提交前跑 `npx vite build`**，体积/产物异常不许提交。
- 改了存档相关逻辑，额外跑模板对应的 `verify-save.cjs`（若该模板存在）。

## 每个模板的验收命令

| 模板 | verify |
|---|---|
| `ui_flat` | `npx vite --port 5193` + `node scripts/verify.cjs` + `node scripts/verify-save.cjs` |
| `three_ui` | `npx vite --port 5194` + `node scripts/verify.cjs` |
| `three_wave` | `npx vite --port 5199` + `node scripts/verify.cjs` |
| `text_idle` | `npx vite --port 5196` + `node scripts/verify.cjs` |
