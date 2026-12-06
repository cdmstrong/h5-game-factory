# HGF-Web Current Best Practices

Last verified: 2026-12-05

HGF-Web 的"正确做法"不来自模型训练数据，而来自 plugin 内两份本地真相：

1. **硬规则**：`rules/hgf-web/*.md` —— domain 唯一、dispatch-only、formatNumber、theme tokens、不改 framework、存档迁移、RewardGate、deliverOnce、单 rAF 等 18 条。
2. **工厂文档**：`engines/hgf-web/docs/`，尤其：
   - `00-框架方案.md`：分层与五形态判断
   - `06-模板实测与踩坑.md` / `07-three_ui模板.md` / `10-波次射击模板.md`：模板实测结论
   - `08-Factory工具链.md`：sync / release 工具链细节

## 形态判断口诀

- **2D 的东西是 UI 就别上 Phaser**；只有 2D 对象参与玩法才值得双 canvas。
- **波次/敌人推进/射击/塔防** → 直接用 `three_wave`，不要从 `three_ui` 从零搭（它自带波次推进、小怪成长、BOSS、升级三选一、关卡/无尽双模式）。

## 改动前先读

- 任何 gameplay 改动前，先读该模板生成的 `AGENTS.md` 的"一个游戏只改这几处"表。
- 任何框架改动，回 `engines/hgf-web/framework/` 改，再 `tools/hgf-sync.mjs` 同步到项目，**禁止改项目里的框架拷贝**。
