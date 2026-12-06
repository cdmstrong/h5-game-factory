---
globs: "src/game/** src/framework/hgf/**"
paths:
  - "src/game/**"
  - "src/framework/hgf/**"
---

# HGF-Web Architecture Rules

玩法规则、状态、框架的分层边界。适用于 HGF-Web（Vite + TS + Phaser/Three/React）项目。

- **玩法规则只写在 `src/game/domain/`**。页面/组件里出现 `coins -= x`、`stock[id] += y` 这类直接改状态，一律打回。
- **页面不改状态**，只能 `runtime.dispatch(command)`；状态变了由框架同步回 UI。
- **不新增全局单例**。要共享状态/服务，放 runtime 或 platform，不挂 `window`、不建模块级单例。
- **`src/game/data/game-data.ts` 运行时只读**。数值表在规则代码里只读不改；改数值走数据文件本身。
- **不改 `src/framework/hgf/`**。要改库 → 回 `engines/hgf-web/framework/hgf/` 改 → `tools/hgf-sync.mjs <本项目>` 同步 → 跑 smoke。改项目里的框架拷贝会被 `--check` 查出漂移。
- **存档加字段不用迁移**（`fromDict` 给默认值即可）；**改字段名/语义必须写迁移**并把 `VERSION` +1。

## 依赖方向

```
domain（规则）← data（数值表）← 页面/UI 只读它们
页面/UI → runtime.dispatch(command) → domain 变更 → runtime 同步 → UI 重读
```

domain 不得 import UI；UI 不得直接 import 并改 domain 状态对象。
