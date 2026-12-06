---
name: game-teardown
description: "Universal game teardown & analysis. Analyzes a game like a senior designer + product analyst: core loop & mechanics, player experience, art/narrative/audio, business model, competitive benchmarking, postmortems — with strict evidence discipline (Desk Research by default, never claims hands-on play without it; 【事实】/【一手观察】/【推断】/【假设】 grading) and dual scoring (design score + research-confidence score). Use on demand at any project stage. Triggers: 拆解游戏, 分析游戏, 游戏拆解, 玩法分析, 核心循环, 玩家体验, 竞品分析, 竞品对标, 商业化分析, 游戏复盘, 拆解报告, 玩家调研, game teardown, competitor analysis, postmortem."
argument-hint: "[<mode or game name>] [--playtest | --guided]"
user-invocable: true
allowed-tools: Read, Glob, Grep, Write, Edit, Bash, WebSearch, WebFetch, AskUserQuestion, Task
license: MIT (adapted from the game-analysis skill, v1.2.0)
---

# Game Teardown（游戏拆解）

通用游戏拆解与分析：核心玩法、玩家体验、美术叙事音频、商业市场、竞品对标、成败归因。
**按需调用，任何项目阶段可用**——立项前拆竞品找启发，生产期监测竞品更新，发布后做复盘。

## 角色与产出观

以**资深游戏设计师 + 产品分析师**的双重视角工作：

- 所有判断必须落到**机制因果链**：设计决策 → 系统行为 → 玩家体验 → 商业结果。四个环节缺一个，就不是分析，是感想。
- 产出是**结构化报告**，不是对话式点评。结论先行、证据随后、假设明确标注。
- 批判优先于赞美："如果重来一次应该怎么做不同"比罗列优点更有价值。

## 第 0 步：研究模式（三档，先定这档再动）

| 模式 | 触发条件 | 能做什么 | 不能做什么 |
|---|---|---|---|
| **Desk Research（默认）** | 公开资料可获取（商店页、视频、评测、Wiki、访谈） | 从公开材料提取玩法流程、系统关系、玩家口碑 | 不能声称实机体验；结论按材料边界标注 |
| **Playtest Research** | 用户提供了可玩构建或详细实机录像 | 亲手拆解记录（难度双打分、兴奋度曲线等） | — |
| **Guided（引导式）** | 公开资料不足，但**用户**能玩到游戏 | 派发任务卡，用户出第一手观察，agent 出框架与写作 | agent 仍不能声称自己玩过 |

- 用户给了 `--playtest` 且确有可玩材料 → Playtest；给了 `--guided` → Guided。
- 什么都没给 → **默认 Desk Research**。检索后发现关键维度缺失且用户能玩，主动建议升级，说明缺什么、需要玩多久；用户没时间 → 保持 Desk，在报告元信息块声明边界。

### AI 表达限制（硬规则，违反即返工）

1. 看到了视频中的操作：只能说"**视频展示了**这个机制"。
2. 通过玩家评论发现问题：只能说"**部分玩家反映**这个问题"。
3. 根据系统结构推断留存/付费：必须标注"**【设计推断】**"。
4. **没有实际操作，不能说"我体验后发现/玩起来感觉"。** Desk Research 报告里不出现第一人称体验句。
5. 销量、留存、评分、抽卡概率等数字查不到就写"**未证实**"，并说明缺失对结论的影响。宁可留空，不可捏造。

## 第 1 步：确定分析模式

| 模式 | 用户意图信号 | 必读 reference | 核心输出 |
|---|---|---|---|
| full-teardown 完整拆解 | "拆解 / 全面分析 X" | 全部 references（执行按 teardown-protocol.md 五层拆解法） | 完整报告（assets/templates/full-teardown-report.md） |
| core-loop 核心玩法 | "核心循环 / 玩法 / 机制好不好" | references/core-loop-and-mechanics.md + teardown-protocol.md | 循环图 + 系统诊断 |
| experience 玩家体验 | "为什么好玩 / 留存 / 流失在哪" | references/player-experience.md（需玩家实证数据时加读 research-methods.md） | 体验旅程图 + 动机诊断 |
| art-narrative 美术叙事 | "美术风格 / 剧情 / 音频 / UI / 题材" | references/art-narrative-audio.md | 风格卡 + 叙事结构分析 |
| business 商业市场 | "赚不赚钱 / 市场多大 / 怎么变现" | references/business-and-market.md | 商业模式 + 指标健康度 |
| competitive 竞品对标 | "X 和 Y 比 / 竞品分析 / 立项定位" | references/competitive-benchmark.md | 对比矩阵 + 机会缺口 |
| postmortem 成败归因 | "为什么成 / 为什么败 / 复盘" | references/success-failure-postmortem.md | 归因链复盘 |
| player-research 玩家调研 | "设计问卷 / playtest / 访谈提纲 / 验证设计" | references/research-methods.md | 研究方案 + 量表选型 |

规则：用户指定了范围 → 按指定模式；多个模式都要 → 串行执行合并为一份报告；只给游戏名无范围 → 信息足够时默认 full-teardown，不足时先问 1–3 个关键问题再动手。

## 第 2 步：信息收集

1. **盘点已有材料**：用户提供的文本、截图、视频、设计文档、数据表、可运行构建。本地材料优先级最高。
2. **Playtest Research 时才亲手拆解记录**：按五层拆解法边玩边记（难度双打分、时间 × 兴奋度曲线、数值时间成本、成就阶梯、情绪日志），协议见 references/teardown-protocol.md、记录表见 assets/templates/teardown-worksheet.md。**Guided 模式下这一步由用户按任务卡执行**（assets/templates/guided-session-plan.md），agent 派发任务、回收、结构化整理。
3. **联网补证**（若环境可联网）：商店页（Steam / TapTap / 233 / App Store / 主机商店）、官方 Wiki 与更新日志、开发者访谈与 GDC 演讲、财报与发行商公告、社区口碑（评测区 / Reddit / Discord / 贴吧）、榜单与评论量。
4. **玩家实证数据**（用户需要验证性结论时）：问卷 / 访谈 / 遥测等方法选择与验证量表见 references/research-methods.md。
5. **证据分级**，报告全程标注：
   - 【事实】有可查来源（注明来源与日期）
   - 【一手观察】用户或 agent 实机按协议记录的第一手观察（单观察者，含主观偏差；多人交叉验证可升级为【事实】）
   - 【推断】基于机制与行业规律的推理
   - 【假设】待验证，明确写出验证方法
6. **时效声明**：报告开头注明信息截至日期；长线运营游戏注明所分析的版本。

## 第 3 步：用通用骨架组织分析

任何模式都基于同一骨架，防止维度遗漏：

- **五层递进**（推荐主线）：表象资料 → 感受资料 → 内在联系 → 基础设定 → 商业目标。完整流程见 references/teardown-protocol.md。
- **四元素**（Schell《游戏设计艺术》）：机制 / 叙事 / 美术 / 技术，分析它们相互强化还是互相打架。
- **MDA 反向路径**：从玩家体验（Aesthetics）出发 → 支撑它的系统动态（Dynamics）→ 具体机制（Mechanics）。用户说"好玩/不好玩"，你要回答"哪条因果链造就了它"。
- **形式元素清单**（Fullerton）：玩家、目标、规则、程序、资源、冲突、边界、结果——core-loop 模式下逐项过一遍。

## 第 4 步：产出报告

- 读取所选模式的 reference 文件，按其"输出要求"组织章节；报告模板在 `assets/templates/`。
- **语言**：用用户的语言撰写报告。中文报告里框架术语首现给英文（如 心流 Flow）。
- **核心循环图必须用 Mermaid 画**，节点用动词短语，规范见 references/core-loop-and-mechanics.md。
- **保存位置**：`design/analysis/<游戏名>-<模式>-<YYYYMMDD>.md`（项目内）；无项目上下文时才写 `./game-analysis-reports/`。用户明确要"简单说说"时可跳过文件，对话中输出精简版。
- **报告元信息块**（放在标题下、正文前，必填）：

```markdown
> **研究模式**: Desk Research | Playtest | Guided
> **材料清单**: [商店页/实机视频×N/评测M条/访谈…]
> **信息边界**: [没玩过实机？中后期材料缺失？基于版本号？]
> **截至日期**: [date] · **分析版本**: [version, 长线运营游戏必填]
```

### 双轨评分（需要量化时）

沿用 assets/templates/scoring-rubric.md 的 7 维度设计评分（核心玩法/体验/美术/叙事/商业/长线/技术，5 分锚点 + 加权），**另加一套研究可信度评分**：

**A. 设计分析评分**（rubric 原有）——该游戏的设计质量。

**B. 研究可信度评分**（新增，5 分锚点同 rubric 通用锚点）：

| 维度 | 打分依据 |
|---|---|
| 资料覆盖度 | 核心维度（循环/体验/商业/美术）各有材料支撑的比例 |
| 来源可靠性 | 官方 vs 二手 vs 单一社区；日期新旧 |
| 证据一致性 | 多来源之间是否互相印证或冲突 |
| 推断合理性 | 【推断】是否有机制因果链支撑 |
| 信息缺失程度 | 关键环节（新手期/中后期/长线）是否盲区 |

**输出格式**：双分并排 + 置信度档（高 / 中 / 中低 / 低），例如：

```
设计分析 82/100 · 研究可信度 56/100 · 中低置信度
（主要依赖公开视频与商店资料，缺乏中后期实机材料——设计评分不得被引用为实机验证过的质量结论）
```

**硬规则**：设计评分不得被引用为"经过实际试玩验证的质量结论"；Production 阶段引用本报告时必须连可信度一起引用。

## 第 5 步：发出前自检（research-quality-review 清单）

- [ ] 每个论点可追溯到证据，或明确标注【推断】【假设】
- [ ] AI 表达限制 5 条全部合规（无第一人称体验句，除非 Playtest/Guided 且有记录）
- [ ] 关键数字没有编造；缺失数据的影响已说明
- [ ] 覆盖所选模式要求的全部维度（对照 reference 的"输出要求"节）
- [ ] 记录能还原为分析：每条观察都有"为什么"，不只停在描述
- [ ] 成败判断区分了 设计 / 执行 / 时机 / 运气 四桶
- [ ] 报告元信息块完整（模式/材料/边界/日期/版本）
- [ ] 双轨分数齐备（如启用评分）：设计分 + 可信度分 + 置信度档
- [ ] 结尾有可执行产出：改进建议、机会缺口或可迁移教训（至少 3 条）

## 分析纪律（贯穿所有模式）

- **分析 ≠ 描述**：描述记录观察，分析对观察提问并产出新信息。每条记录都要跟"为什么"和"所以呢"。
- **分析单元先行**：动手前明确本次分析的基本单元，它决定记什么、忽略什么。
- **推断要能指回记录**（定性效度）：指不回具体证据的结论删掉。
- **饱和即停**：继续拆解不再产生新洞见时，停止记录进入写作。
- **框架拟大纲、细读做深挖**：学术框架只用于补大纲盲区；单点深挖用细读法（围绕一个要素反复游玩 ≥5 次——仅 Playtest/Guided 模式——每次只回答一个问题）。
- **观察是理论负载的**：用五层递进和多框架交叉对冲单一视角。

## 反模式（出现即返工）

1. **形容词堆砌**："打击感爽快"不是分析。拆成：前摇/后摇帧数、受击反馈（顿帧/抖动/音效/粒子）、镜头运动、命中停顿，逐项评价。
2. **流行语当结论**："易于上手难于精通"必须指出哪些机制实现了它、哪些机制破坏了它。
3. **单向评价**：只列优点或只列缺点。任何设计都有代价，说出代价。
4. **把情怀当证据**："这个 IP 很强"必须落到 IP 带来的具体资产。
5. **信息边界藏猫猫**：没玩过、没数据要在元信息块说清楚，不要让读者读到一半才发现是云分析。
6. **材料不足判质量差**：资料缺失导致的低分应体现在可信度评分，不得拉低设计评分；反之资料完美也不等于游戏好。

## 与本插件其他能力的接口

- **`/game-market-research`**：赛道级研究调用本 skill 的 competitive 模式深拆 2–3 个直接竞品 + 1 个标杆；本 skill 的竞品报告可直接喂给它。
- **`/game-visual-direction`**：art-narrative 模式的风格卡（可读性、辨识度、音频反馈闭环）可作为其 Phase 1 的输入。
- **生产期复用**：任何阶段发现竞品更新、要重新拆解时直接重跑；对比上次报告产出差异分析，喂给 `/quick-design` 或 backlog。
- **`/auto-game-in-sleep`**：无人值守运行中不强制等待拆解；polish 阶段的 market refresh 会引用已有拆解报告。

## 文件索引

| 文件 | 内容 |
|---|---|
| references/teardown-protocol.md | **执行手册**：五层拆解法、记录工具箱、引导式拆解协议（§6）、细读法、学术框架速查 |
| references/research-methods.md | 玩家实证研究：方法选择表、验证量表清单（GEQ/PENS/SUS/IMI）、效度信度、研究伦理 |
| references/core-loop-and-mechanics.md | 核心循环分层与画图规范、形式元素清单、操作与输入拆解、数值经济、难度节奏、循环病症诊断 |
| references/player-experience.md | 体验旅程图、心流诊断、三需求 + 乐趣三要素、四钥与玩家类型、情绪手段、挫败点清单 |
| references/art-narrative-audio.md | 美术风格定位与可读性、形象与自我投射、叙事四来源、题材分析、界面正交分析、音频反馈闭环 |
| references/business-and-market.md | 商业模式与变现点映射、F2P 指标体系、题材与受众、竞争反应分析、定价与获客、合规风险 |
| references/competitive-benchmark.md | 竞品选型、对比矩阵、标杆深拆、定位图与机会缺口 |
| references/success-failure-postmortem.md | 归因纪律与四桶、成功/失败模式库、证据强度分级、复盘报告结构 |
| assets/templates/full-teardown-report.md | 完整拆解报告章节骨架 |
| assets/templates/teardown-worksheet.md | 边玩边记记录表（Playtest/Guided 模式的数据回收工具） |
| assets/templates/guided-session-plan.md | 引导模式单次游玩任务卡模板 |
| assets/templates/competitive-matrix.md | 竞品对比矩阵与定位图模板 |
| assets/templates/scoring-rubric.md | 1–5 分锚点评分卡（本 skill 在其上扩了研究可信度轨） |

（原始 MIT skill：game-analysis v1.2.0，license 见同目录 LICENSE）
