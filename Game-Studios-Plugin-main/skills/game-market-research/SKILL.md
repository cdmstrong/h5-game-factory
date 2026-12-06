---
name: game-market-research
description: "Market research for a game concept: genre analysis, three-tier competitive landscape (direct/indirect/aspirational with teardown deep-dives via /game-teardown), market sizing with per-platform data models (Steam/TapTap/233/H5/mobile — never transplant one platform's numbers onto another), audience profiling, trend detection, and positioning strategy. Evidence-graded (【事实】/【推断】/【假设】/【未证实】) with a research-confidence score. Use before committing to production, and re-run during Production/Polish as a market refresh. Triggers: market research, competitive analysis, market sizing, audience analysis, is this game viable, similar games, 市场调研, 竞品分析, 市场规模, 用户画像, 立项, 赛道分析."
argument-hint: "[game-concept | genre | refresh]"
user-invocable: true
allowed-tools: Read, Glob, Grep, Write, Edit, Bash, WebSearch, WebFetch, AskUserQuestion, Task
model: sonnet
---

# Game Market Research（市场调研）

为游戏概念做市场验证：赛道分析 → 竞品地图 → 市场规模 → 用户画像 → 趋势 → 定位。
**研究不是确认偏误**——如果调研发现赛道饱和或受众太小，这是有价值的发现，不是调研失败。

**产出**：`design/market-research/market-research-brief-[date].md`。
**落位**：Concept 阶段可选步骤（`/brainstorm` 之后、`game-concept.md` 定稿之前）；
Production/Polish 期可重跑（`refresh`），对比上次 brief 产出差异报告喂给 `/quick-design` 或 backlog。

## 关键规则

1. **每个量化模型必须声明适用平台、数据来源、样本范围和误差限制。**
   无法获得的数据不得用其他平台的数据直接替代——缺哪个维度就标【未证实】，并说明该缺失对结论的影响。
2. **时效优先**：市场数据以最近 12 个月为优先；每个数字注明来源日期。三年前火热的赛道现在可能已饱和。
3. **独立开发尺度，不是 AAA 尺度**：单人做 $15 游戏的市场估算与 200 人团队做 $70 游戏完全不同。所有结论按实际团队规模、预算、时间线校准。
4. **定位是差异化，不是功能列表**："一个有战斗的银河城"不是定位；"每个能力都是一件乐器的银河城"才是。
5. **证据分级贯穿全程**：【事实】（可查来源+日期）/【推断】（机制与行业规律推理）/【假设】（待验证，写出验证方法）/【未证实】（查不到，宁缺毋假）。报告结尾附研究可信度评分。
6. **诚实结论**：Go / Go with modifications / Pivot / No-go 都是有价值的产出。

## Phase 0: 平台语境（新增，先于一切）

先声明本次研究的**发行平台组合**（可多选），后续所有量化按所选平台的数据模型执行：

| 平台 | 可用指标 | 估算方法 | 误差边界 |
|---|---|---|---|
| **Steam（PC 独立）** | 评论数、愿望单、同时在线、价格与折扣史 | 评论 × 30–80 估销量（随品类/价格浮动）；愿望单转化 10–20%（首周）；可比标题法 discount 50% 防幸存者偏差 | 乘数因品类波动大；愿望单数据非公开时只能类比 |
| **TapTap** | 预约数、下载量、评分、评论量、更新频率 | 预约→下载转化类比同类；评论量与下载量比例参照站内同类头部；看榜单位次与持续时长 | 无官方销量口径；以同类可比+社区声量三角验证 |
| **233 小游戏 / 国内小游戏平台** | 平台曝光位、广告变现数据、留存表现、玩法榜单 | 以同类玩法榜单位置与平台扶持政策推断流量；变现按 eCPM 与留存结构推 | 平台流量分配不透明；结论以【推断】为主 |
| **H5 网页游戏（含海外）** | 流量来源、访问量、广告模式、会话深度 | 渠道导流类比；会话时长与广告位结构推变现 | 无商店评论锚点；需用户提供后台数据时标注【一手观察】 |
| **手机 App（iOS/安卓）** | 下载量、评分、内购榜单、广告 SDK | 榜单排名→区间下载量；同类留存/ARPU 基准类比 | 双端差异大；区分内购驱动与广告驱动 |
| **主机** | 实体/数字销量估算、MC 评分 | 发行商公告 + 媒体估算 | 独立游戏样本少 |

**规则**：skill 文件只固化方法论与指标名，**不预置具体行业数值**——具体基准值每次研究联网取证再填入报告（防止 skill 本身变成过时数据源）。跨平台项目按平台分别估算后汇总，不混用乘数。

## Phase 1: 赛道分析

- 概念的主/副品类；品类当前生命周期（新兴 / 成长 / 成熟 / 饱和）；玩家对品类的默认期待；最近一次品类内重大商业成功是何时。
- 方法：检索"[品类] 游戏 [当前年份]"；查各平台品类标签页与游戏总数；看品类社区（ subreddit / 贴吧 / Discord）活跃度；看直播与视频观看数据。
- 产出：品类卡片（品类 / 生命周期 / 玩家期待 / 近期代表作 / 健康信号）。

## Phase 2: 竞品地图（三层 + 拆解协同）

- **直接竞品**（同品类同受众）：至少 3–5 个。
- **间接竞品**（不同机制满足同一情感需求）：至少 2–3 个。
- **标杆竞品**（质量或市场位置的参照，可跨品类）：1–2 个。

**拆解协同（本插件新增）**：从直接竞品中选 2–3 个 + 标杆 1 个，调用 **`/game-teardown competitive`** 模式做深拆（核心循环、成长、商业化、玩家反馈——按其证据纪律与 Desk Research 默认），拆解结论汇总进本 brief 的竞品分析节；teardown 报告留档 `design/analysis/`，brief 里引用路径不复制正文。

每个竞品记录：名称 / 层级 / 平台 / 价格 / 发售日期 / 评分与评论量 / 收入估算（注明方法与日期）/ 差异化点 / 常被批评点 / 对本项目的定位意义。对比矩阵用 `/game-teardown` 的 `assets/templates/competitive-matrix.md`。

## Phase 3: 市场规模

按 Phase 0 选定的平台数据模型分别估算：

- **TAM**：全平台该品类玩家总量。
- **SAM**：目标平台 + 目标价位 + 支持语言内可达的玩家。
- **SOM**：营销预算与可见度下现实可拿到的份额——独立游戏通常第一年为 SAM 的 0.1–1%【推断，需按平台校准】。
- 收入估算（保守 / 中等）+ 回本所需销量。
- 可比标题法：找 3–5 个最接近的游戏，平均其估算销量后 **×0.5** 防幸存者偏差。
- **每个数字旁边标注**：来源平台 / 方法 / 日期 / 置信标签。

## Phase 4: 用户画像

- **人口统计**：年龄段、平台偏好、付费习惯、单次会话时长。
- **动机（Bartle / SDT，与 `/brainstorm` 的理论节同源）**：服务哪些动机（成就/探索/社交/竞争/创造/放松）；玩家追求什么情绪状态（刺激/平静/精通/惊奇/联结）。
- **行为**：哪里发现新游戏（平台浏览 / 短视频 / 社区 / 主播）；什么影响购买（评分、试玩、价格、朋友推荐）；对早期访问/bug 的容忍度。
- **社区信号**：活跃社群在哪；玩家说想要但没有的东西是什么；同类游戏最常见的抱怨是什么——**未满足需求就是定位机会**。

## Phase 5: 趋势检测

品类趋势（扩张/收缩、新兴子品类、走红的机制与题材）· 平台趋势（平台政策与机会窗口）· 技术趋势 · 文化趋势 · **时机分析**：同窗口上线的竞品（查各平台 upcoming）、平台大促日历、品类季节性（如 cozy 游戏 Q4 峰值）。趋势覆盖到发售窗口为止，不是只看当下。

## Phase 6: 定位策略

- **定位陈述**：`For [目标用户] who want [核心需求], [游戏名] is a [品类] that [独特价值]. Unlike [主要竞品], it [关键差异点].`
- **自检**：过"So what?"测试（玩家会在乎吗）；差异点是否真实可防守；与设计 pillars 对齐；一张商店页截图能不能传达；主播一句话能不能讲明白。
- **定价建议**：按直接竞品价格带、品类价位预期、回本销量倒推。
- **上线窗口建议**：避开大竞品前后两周；对齐/避开平台促销节点。

## 报告格式

`design/market-research/market-research-brief-[date].md`：

```markdown
# Market Research Brief: [概念名]

> 研究模式: Desk Research ｜ 平台组合: [Steam/TapTap/…] ｜ 截至: [date] ｜ Refresh of: [上次 brief 路径，如有]

## Executive Summary
[3–5 句：概念是否可行？机会在哪？风险在哪？结论 Go / Go with modifications / Pivot / No-go]

## 赛道分析 / 竞品地图（含 teardown 报告路径引用）/ 市场规模（TAM/SAM/SOM，逐平台）
## 用户画像 / 趋势 / 定位策略（定位陈述 + 定价 + 窗口）

## 风险
| 风险 | 概率 H/M/L | 影响 H/M/L | 缓解 |
|---|---|---|---|

## 证据与置信度
- 主要数据来源清单（平台 + 日期）
- 【未证实】项及影响说明
- **研究可信度评分**: [高/中/中低/低] —— 资料覆盖度 / 来源可靠性 / 证据一致性 / 推断合理性 / 信息缺失程度（与 /game-teardown 双轨评分的 B 轨同一方法）
```

**Refresh 模式**（参数含 `refresh`）：读上一份 brief，只重跑有变化的维度（新品类竞品、竞品大更新、平台政策变化），产出差异报告：什么变了、对本项目定位/定价/窗口的影响、建议动作（喂给 `/quick-design` 或 backlog）。

## 自检（发出前，与 /game-teardown 共用研究质量清单）

- [ ] 每个量化数字标注了平台、方法、来源日期、置信标签
- [ ] 没有跨平台数据挪用（Steam 乘数没算到 TapTap 头上）
- [ ] 至少 5 个直接/间接竞品有真实数据；其中 2–3 个有 teardown 深拆
- [ ] 市场规模用了至少一种量化方法且声明误差
- [ ] 定位陈述过"So what?"测试
- [ ] 结论诚实（包括 No-go）；趋势覆盖到发售窗口
- [ ] 研究可信度评分已给出

## 与其他能力的接口

- **`/game-teardown`**：Phase 2 深拆竞品；brief 引用其报告路径。
- **`/brainstorm`**：跑在它之后；用户画像的 Bartle/SDT 与 brainstorm 的玩家心理学框架同源；brief 的未满足需求可反哺 ideation。
- **`/game-visual-direction` 与 `/art-bible`**：定位陈述与用户画像分别约束 art-bible 的 Visual Identity Statement 与 visual-direction 的三统一（服务谁、差异是什么）。
- **`/gate-check`（concept 门）**：缺市场研究 brief = CONCERNS，不阻断（纯文字/小游戏/已定题材可跳过——跳过要写进决策日志）。
- **`/auto-game-in-sleep`**：无人值守运行不强制等待市场研究；polish 阶段可自动做一次 refresh 写进 morning report。

## 溯源

方法论来自 AlterLab GameForge Market Research Workflow v1.3.0（用户授权融合）；已按本插件惯例重构：平台化数据模型（Phase 0）、teardown 协同（Phase 2）、证据分级与置信度（与 game-teardown 共用）、refresh 模式为本次融合新增。AlterLab 原引用的 `@templates/competitive-analysis.md`、`@docs/game-design-theory.md` 不存在，已分别替换为本插件的 `/game-teardown` 模板与 brainstorm 理论节。
