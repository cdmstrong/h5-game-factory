---
name: h5-game-factory
description: 用本地 h5-game-factory（Vite + TypeScript + Phaser 4 / Three.js / React 19 的 H5 游戏工厂）从三套现成模板（ui_flat 纯 2D / three_ui 3D+DOM / text_idle 纯文字）新建一款 H5 小游戏项目，并给新项目落一份项目级 AGENTS.md；可选安装 CCGS 开发 harness（.claude/、CLAUDE.md marker、framework-lock.json）；也用于在已有 hgf 项目里加减页面/面板、改数值换皮、跑 verify 自检、把工厂的 framework/hgf 运行时框架或 CCGS harness 升级到项目里。当用户提到「新建 H5 游戏 / 开个新游戏项目 / 用 hgf 模板 / h5-game-factory / new-game / text_idle / ui_flat / three_ui / 换皮 / 加一个页面 / 跑 verify / 升级框架 / 升级 harness / ccgs-sync」时使用。
agent_created: true
---

# h5-game-factory

工厂只做一件事：**从跑通的模板生出下一个项目**。

这里有两层框架，不要混：

- **HGF 运行时框架**：`framework/hgf/`，给玩家运行；每个游戏项目拿一份拷贝，用 `hgf_lock.json` 记版本。
- **CCGS 开发 harness**：`ccgs/` submodule，给 Claude/开发者用；可选安装到项目根目录，用 `docs/framework-lock.json` 记版本。

新建项目 + 写清项目规矩（AGENTS.md）是两个固定产物，缺一个都不算完成。是否安装 CCGS harness 是第三个选择，默认按场景决定；装了就必须同时落 `docs/framework-lock.json`。

权威说明见工厂里的 `docs/HARNESS.md`；本文只给操作步骤。

## 0. 先定位工厂和 harness

```bash
~/.claude/skills/h5-game-factory/scripts/hgf.sh factory
~/.claude/skills/h5-game-factory/scripts/hgf.sh ccgs-factory
```

解析顺序：`$H5_FACTORY` → `~/coding/auto-games/Phaser/h5-game-factory` → 在 `~/coding` 下浅层查找
`framework/hgf/HGF_VERSION.txt`。找不到就**停下来问用户工厂在哪**，不要自己 clone 或凭记忆编路径。

如果 `ccgs-factory` 输出为空或报错，说明 CCGS submodule 没初始化；涉及 harness 的操作要先让用户处理，不要跳过。

```bash
GF=/Users/chendongming/coding/auto-games/Phaser/h5-game-factory   # 实际值以 hgf.sh factory 输出为准
```

后续命令也可以直接用包装脚本（推荐，路径不用自己拼）：

```bash
HGF=~/.claude/skills/h5-game-factory/scripts/hgf.sh
```

## 流程路由

本 skill 只保留高频步骤。遇到下列意图时，先读对应流程文档，不要把流程堆回 skill 正文：

- GitHub / 建仓 / remote / SSH / private / public：`docs/workflows/github.md`
- 多语言 / 中英文 / 翻译 / locale / 漏翻：`docs/workflows/i18n.md`
- 多端操作 / 手机端 / 电脑端 / 键鼠 / 虚拟摇杆：`docs/workflows/input-mapping.md`
- 双层框架 / 版本锁定 / harness：`docs/HARNESS.md`

默认规则：GitHub 仓库默认 private，remote 默认 SSH；公开仓库必须用户明确授权。skill 不自动创建 GitHub 仓库。

## A. 新建一款游戏

### A1. 先问清四件事，别猜

1. **题材与核心循环**：玩家做什么、资源怎么循环、卡成长的是什么（决定 `src/game/data/**` 怎么填）。
2. **形态与模板**（用户说不出就按题材推荐，对照见 `references/templates.md`）：
   - 纯 2D 玩法（消除/塔防/2D 经营，需要画面内交互对象）→ `ui_flat`
   - 3D 场景 + 2D 界面（3D 展示/摆放，UI 是面板）→ `three_ui`
   - 纯文字数值（放置/文字冒险/施政模拟，不需要 canvas）→ `text_idle`
   - 判断口诀：**2D 的东西是 UI 就别上 Phaser；只有 2D 对象参与玩法才值得上引擎。**
3. **目录名与游戏名**：目录用英文短横线（`../tea-shop`），游戏名是中文显示名（`灵茶小铺`）。
4. **是否安装 CCGS harness**：默认建议安装（尤其要后续用 skills/agents 协作开发时）。用户明确不要才跳过。安装时还要确认 profile：`minimal`（默认）、`standard`、`full`。

目录必须在**空目录或不存在**（脚手架拒绝非空目标），建议同级于工厂（`../xxx`）。

### A2. 一条命令建项目

不装 harness：

```bash
"$HGF" new ui_flat ../tea-shop "灵茶小铺"
```

装 harness（推荐）：

```bash
"$HGF" new ui_flat ../tea-shop "灵茶小铺" --ccgs
"$HGF" new ui_flat ../tea-shop "灵茶小铺" --ccgs --profile standard
```

脚本做的事：复制模板 → 从工厂根拷框架（按模板白名单裁剪渲染基座）→ 替换游戏名 →
复制 `tsconfig.base.json` 并改写 extends → 写 `hgf_lock.json` → **生成项目级 `AGENTS.md`** →
可选安装 CCGS harness（`.claude/`、`studio-tests/`、marker 化 `CLAUDE.md`、`docs/framework-lock.json`）→
`git init` + 首次提交。加 `--no-git` 跳过 git。

### A3. 安装依赖 + 自检（不许跳过）

```bash
cd ../tea-shop
npm install                 # 走项目里的 .npmrc（npmmirror）
npx tsc --noEmit            # 类型必须干净
npx vite --port <模板端口> &  # ui_flat 5193 / three_ui 5194 / text_idle 5196（--strictPort 推荐）
node scripts/verify.cjs     # 必须全绿（ui_flat 另有 verify-save.cjs）
```

验证红了先修，不要在上面继续写玩法。verify 脚本靠 URL 环境变量认端口，
非默认端口时传 `UI_FLAT_URL` / `THREE_UI_URL` / `MAYOR_URL`。

装了 harness 还要检查：

```bash
"$HGF" ccgs-check ../tea-shop     # 应为 0 项变更
```

### A4. 确认 AGENTS.md 和 harness 真的落了盘

```bash
test -f ../tea-shop/AGENTS.md && grep -c '{{' ../tea-shop/AGENTS.md; head -1 ../tea-shop/AGENTS.md
```

期望：文件存在、无 `{{` 占位符、开头是 `# AGENTS.md · <游戏名>`、改动点清单与模板一致。

- 脚本已生成 → **不要重写**，只在真加了页面/面板或换了主题文件时同步对应小节。
- 文件缺失（用户手工拷的模板）→ 照 `references/templates.md` 的「改动点」手工补一份。

如果装了 CCGS harness，还要确认：

```bash
test -f ../tea-shop/.claude/skills/dev-story/SKILL.md
test -f ../tea-shop/docs/framework-lock.json
grep -q '<!-- HGF:BEGIN -->' ../tea-shop/CLAUDE.md
grep -q '<!-- CCGS:BEGIN -->' ../tea-shop/CLAUDE.md
```

`CLAUDE.md` 的 marker 块由工具管理；不要手改块内内容，要改就改工厂源并同步。

### A5. 交付时报告

项目路径、模板与框架版本（`hgf_lock.json`）、verify 的实际输出行、AGENTS.md 是否就位、
是否安装 CCGS harness 及其版本（`docs/framework-lock.json`）、`hgf.sh ccgs-check` 的结果、
下一步该改哪几个文件（按模板见 `references/templates.md` 的「只改这几处」表）。
**没被要求就不要动数值和玩法。**

## B. 在已有 hgf 项目里干活

先读项目根的 `AGENTS.md`（那是本项目规矩，比本 skill 更具体）；有 `CLAUDE.md` 时同时读 marker 里的项目约定。
再只碰模板声明的那几处（通用版见 `references/templates.md`）。原则：

- **UI 不改状态**：只 `runtime.dispatch(command)`；快照变了由框架同步到 UI。
- **页面只画不算**：数字走 `formatNumber()`，颜色字号走主题 token。
- **加页面/面板三步**（少一步 verify 就红）：写页面/组件 → 注册进 Shell/ShopView →
  在 `scripts/verify.cjs` 补断言（+1 项检查，必要时补截图）。
- **StrictMode 铁律**（React 模板）：game 单例在模块级创建；组件 cleanup 只调
  `stopSession()`，**绝不调 `destroy()`**——会解绑 store，表现为"点了按钮 UI 不动"。

每轮改完：

```bash
npx tsc --noEmit                       # 类型
node scripts/verify.cjs                # 浏览器验收（dev server 要开着）
npx vite build                         # 改了构建相关才跑
```

## C. 已有项目接入与升级框架

两层框架分开处理，**永不直接改项目里的 `src/framework/hgf` 或手改 `CLAUDE.md` marker 块**。

### C0. 给已有项目首次安装 CCGS harness

适用于普通 Web/HGF 项目想接入 factory + CCGS harness，但项目里还没有
`.claude/`、`docs/framework-lock.json` 的情况。city-world 这类“已经开发了一部分”的项目走这里。

默认**只安装 CCGS harness**，不注入 HGF runtime framework。只有用户明确说“也把 HGF 框架同步进来/改造成 HGF 项目”时，才额外运行 C1 的 `hgf-sync`。

```bash
"$HGF" ccgs-init <项目目录>
```

它等价于：

```bash
node "$GF/tools/ccgs-sync.mjs" <项目目录>
```

首次安装会：

- 创建 `.claude/`、`studio-tests/`；
- 生成或 marker 化 `CLAUDE.md`；
- 生成 `docs/framework-lock.json`；
- 保留 `AGENTS.md`、`src/`、`tests/`、`package.json`；
- 保留已有 `project.yaml`，不覆盖；
- 不创建或覆盖 `AGENTS.md`（除非是新项目生成流程 A）。

首次安装后必须检查：

```bash
"$HGF" ccgs-check <项目目录>
```

### C1. HGF 运行时框架

```bash
"$HGF" check               # 所有模板漂移检查（exit 1 = 有人偷改了拷贝）
"$HGF" sync                # 刷进所有模板
"$HGF" release             # 同步 + 全量单测 + 浏览器验收（红了不许提交）
"$HGF" release --no-e2e    # 没开 dev server 时用
```

给**单个项目**刷 HGF：

```bash
node "$GF/tools/hgf-sync.mjs" <项目目录> --check
node "$GF/tools/hgf-sync.mjs" <项目目录>
```

跑不过 = 这次框架改动不兼容，回滚框架或改项目适配代码，不要强推。

### C2. CCGS 开发 harness

首次安装和升级都用同一个底层工具：`ccgs-init` 是首次安装入口，`ccgs-sync` 是通用同步入口。

```bash
"$HGF" ccgs-check <项目目录>                    # 检查是否漂移
"$HGF" ccgs-sync <项目目录>                     # 安装或升级到当前 ccgs submodule commit
"$HGF" ccgs-sync <项目目录> --dry-run           # 只看计划
"$HGF" ccgs-sync <项目目录> --to <tag-or-commit> # 指定版本 / 回滚
```

也可以直接调工厂工具：

```bash
node "$GF/tools/ccgs-sync.mjs" <项目目录> --check
node "$GF/tools/ccgs-sync.mjs" <项目目录> --to <tag-or-commit>
```

`ccgs-sync` 只覆盖 CCGS 拥有的路径；`AGENTS.md`、`src/game/**`、`src/ui/**`、
`src/framework/hgf/**`、`tests/**`、`package.json` 不会被碰。`project.yaml` 已存在时不覆盖；
`CLAUDE.md`、`.gitignore`、`technical-preferences.md` 只更新 marker 块。

### C3. 版本回滚 / 不升级

每个装了 harness 的项目都有 `docs/framework-lock.json`，记录当前 HGF/CCGS 版本。

- **旧项目首次接入**：用 `ccgs-init`；不要把工厂最新版自动灌进项目源码。
- **旧项目不升级**：什么都不做。工厂主仓库更新不会影响它。
- **升级**：显式运行 C1 和/或 C2 的同步命令。
- **回滚**：用 `--to <tag-or-commit>` 指定旧版本。`hgf-v0.1.0` 是 HGF 的 tag；CCGS 用 CCGS 仓库自己的 tag/commit。

不要把工厂最新版自动灌进所有旧项目；升级永远是项目主动行为。

## D. 架构红线（改框架或加模板前先读）

```bash
"$HGF" arch    # 分层校验，违规 exit 1
```

| 层 | 不许 import |
|---|---|
| `core / app` | Phaser、Three、React、RexUI、Zustand、Motion、Tailwind、DOM API |
| `platform` | 引擎与 UI 库（浏览器 API 豁免：storage / safe-area） |
| 模板游戏代码 | 绕过适配层直接摸引擎（`three` 只许在 `game/scene/`；`phaser4-rex-plugins` 只许装配入口） |

Harness 红线：

- 不手改项目里的 `src/framework/hgf/`；改库回工厂、提版本、同步。
- 不手改 `CLAUDE.md` 的 `HGF:BEGIN/END`、`CCGS:BEGIN/END` 块；改工厂源再同步。
- 不把 `project.yaml`、`technical-preferences.md` 的 setup-engine 结果回退为模板默认值。
- 旧项目不跑同步命令，就不能声称它升级了。

已知大坑速查（详见工厂 `docs/`）：RexUI 10 个陷阱（docs/03）、Container hitArea 与渲染原点
不一致（docs/06 第 1 条）、StrictMode 解绑 store（docs/07）、`Vector3.project` 不更新相机
矩阵（spike-c）。

## 不许破的几条

1. 玩法规则只在 `domain/`；页面/组件里出现 `coins -= x`、`stock[id] += y` 就是错。
2. UI 只 dispatch；页面自己不算钱、不拼「万/亿」。
3. 颜色/字号只从主题出（`theme/tokens.ts` 或 Tailwind `@theme`），不硬编码。
4. 不新增全局单例；共享的东西放 runtime 或 platform。
5. 不改项目里的 `src/framework/hgf/`；改库回工厂、提版本、同步。
6. 存档加字段不用迁移；改字段名/语义必须写迁移并升 `VERSION`。
7. 广告发奖走 `RewardGate.claim()`，内购发货走 `deliverOnce()` 且只看 `resultCode`。
8. 静态表 `src/game/data/**` 运行时只读；`game-data.ts` 只做聚合导出；`Object.freeze` / `as const`。
9. 装了 CCGS harness 的项目必须保留 `docs/framework-lock.json`；版本升级/回滚都要显式同步。
10. 面向用户的输出默认简体中文；命令、路径、代码标识符、状态 token 保持原文。
