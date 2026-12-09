---
name: h5-game-factory
description: 用 plugin 内置的 HGF-Web 引擎（Vite + TypeScript + Phaser 4 / Three.js / React 19）从四套现成模板（ui_flat 纯 2D / three_ui 3D+DOM / three_wave 波次射击 / text_idle 纯文字）新建一款 H5 小游戏项目，并给新项目落一份项目级 AGENTS.md；也用于在已有 hgf 项目里加减页面/面板、改数值换皮、跑 verify 自检、把框架升级到项目里。当用户提到「新建 H5 游戏 / 开个新游戏项目 / 用 hgf 模板 / h5-game-factory / new-game / text_idle / ui_flat / three_ui / three_wave / 换皮 / 加一个页面 / 跑 verify / 升级框架」时使用。
agent_created: true
---

# h5-game-factory

工厂只做一件事：**从跑通的模板生出下一个项目**。

运行时框架 `framework/hgf/`（在 plugin 的 `engines/hgf-web/` 里）给玩家运行；每个游戏项目拿一份拷贝，用 `hgf_lock.json` 记版本。**项目里的拷贝不许手改**——要改库，回 `engines/hgf-web/framework/hgf/` 改，再 `tools/hgf-sync.mjs` 同步。

新建项目 + 写清项目规矩（AGENTS.md）是两个固定产物，缺一个都不算完成。

> **CCGS 已退役。** `hgf.sh` 里的 `ccgs-*` 命令、`new --ccgs`，以及
> `engines/hgf-web/docs/HARNESS.md` 整篇讲的 CCGS harness，指向的
> `ccgs/` 目录和 `tools/ccgs-sync.mjs` 在 plugin 里**都不存在**，调用必然报错。
> 不要再用，也不要照 HARNESS.md 做。开发侧的流程由 plugin 自己的
> `/game-studios-init` + `.studio/` + `rules/hgf-web/*` 承担。

**本 skill 在整个 plugin 流程里的位置**：它是 HGF-Web 引擎通道的"建项目/改项目"入口。
其余 skill（`/setup-engine`、`/smoke-check`、`/dev-story`、`/test-setup` …）遇到
HGF-Web 时读同一份引擎真相：
`${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md`
（目录归属、命令与端口、测试与取证、美术音频落位、没有的东西）。

## 0. 先定位引擎

```bash
HGF="${CLAUDE_PLUGIN_ROOT}/skills/h5-game-factory/scripts/hgf.sh"
"$HGF" factory        # 打印引擎根（<plugin>/engines/hgf-web）
"$HGF" version        # 框架版本
```

脚本只从自身位置解析 plugin 内置引擎，不依赖任何外部工厂目录；找不到就说明 plugin 复制不完整，**停下来让用户补全**，不要自己 clone 或凭记忆编路径。

后续命令都可以用这个包装脚本（推荐，路径不用自己拼）。

## 流程路由

本 skill 只保留高频步骤。遇到下列意图时，先读对应流程文档，不要把流程堆回 skill 正文：

- GitHub / 建仓 / remote / SSH / private / public：`docs/workflows/github.md`
- 多语言 / 中英文 / 翻译 / locale / 漏翻：`docs/workflows/i18n.md`
- 多端操作 / 手机端 / 电脑端 / 键鼠 / 虚拟摇杆：`docs/workflows/input-mapping.md`

默认规则：GitHub 仓库默认 private，remote 默认 SSH；公开仓库必须用户明确授权。skill 不自动创建 GitHub 仓库。

## A. 新建一款游戏

### A1. 先问清三件事，别猜

1. **题材与核心循环**：玩家做什么、资源怎么循环、卡成长的是什么（决定 `game-data.ts` 怎么填）。
2. **形态与模板**（用户说不出就按题材推荐，对照见 `references/templates.md`）：
   - 纯 2D 玩法（消除/塔防/2D 经营，需要画面内交互对象）→ `ui_flat`
   - 3D 场景 + 2D 界面（3D 展示/摆放，UI 是面板）→ `three_ui`
   - 波次/敌人推进/射击/塔防 → `three_wave`（自带波次、BOSS、升级三选一、关卡/无尽）
   - 纯文字数值（放置/文字冒险/施政模拟，不需要 canvas）→ `text_idle`
   - 判断口诀：**2D 的东西是 UI 就别上 Phaser；只有 2D 对象参与玩法才值得上引擎。**
3. **目录名与游戏名**：目录用英文短横线（`../tea-shop`），游戏名是中文显示名（`灵茶小铺`）。

目录必须在**空目录或不存在**（脚手架拒绝非空目标），建议同级于当前工作目录（`../xxx`）。

### A2. 一条命令建项目

```bash
"$HGF" new ui_flat ../tea-shop "灵茶小铺"
"$HGF" new three_wave ../zombie-road "僵尸公路"
```

脚本做的事：复制模板 → 从引擎根拷框架（按模板白名单裁剪渲染基座）→ 替换游戏名 →
复制 `tsconfig.base.json` 并改写 extends → 写 `hgf_lock.json` → **生成项目级 `AGENTS.md`** →
`git init` + 首次提交。加 `--no-git` 跳过 git。**它不装依赖。**

> 不要再加 `--ccgs` / `--profile`：CCGS 已退役，`hgf.sh` 会直接报"ccgs submodule 未初始化"。

### A3. 安装依赖 + 自检（不许跳过）

```bash
cd ../tea-shop
npm install                 # 走项目里的 .npmrc（npmmirror）
npx tsc --noEmit            # 类型必须干净
npx vite --port <模板端口> --strictPort &   # ui_flat 5193 / three_ui 5194 / three_wave 5199 / text_idle 5196
node scripts/verify.cjs     # 必须全绿（ui_flat 另有 verify-save.cjs）
```

验证红了先修，不要在上面继续写玩法。verify 脚本靠 URL 环境变量认端口，
非默认端口时传 `UI_FLAT_URL` / `THREE_UI_URL` / `THREE_WAVE_URL` / `MAYOR_URL`。
**verify 不自带 dev server**，必须先起 vite。

域层单测不在项目里跑（项目没有 vitest）：`cd "$("$HGF" factory)" && npx vitest run`。
`three_wave` 没有单测，回归全靠 `verify.cjs`。

### A4. 接入 plugin 的开发流程（可选但推荐）

```bash
/game-studios-init          # 幂等叠加 .studio/、rules、agents；不覆盖已生成的 AGENTS.md
/setup-engine HGF-Web       # 把引擎钉进 .studio/technical-preferences.md
```

顺序固定：**先 `new-game`，再 `init`**。反过来 `init` 会先建出空的 `AGENTS.md`。

### A5. 确认 AGENTS.md 真的落了盘

```bash
test -f ../tea-shop/AGENTS.md && grep -c '{{' ../tea-shop/AGENTS.md; head -1 ../tea-shop/AGENTS.md
```

期望：文件存在、无 `{{` 占位符、开头是 `# AGENTS.md · <游戏名>`、改动点清单与模板一致。

- 脚本已生成 → **不要重写**，只在真加了页面/面板或换了主题文件时同步对应小节。
- 文件缺失（用户手工拷的模板）→ 照 `references/templates.md` 的「改动点」手工补一份。

### A6. 交付时报告

项目路径、模板与框架版本（`hgf_lock.json`）、verify 的实际输出行、AGENTS.md 是否就位、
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

## C. 升级框架

`src/framework/hgf/` 在项目里是**只读拷贝**，永不手改。

```bash
GF="$("$HGF" factory)"
node "$GF/tools/hgf-sync.mjs" <项目目录> --check   # 只看漂移（exit 1 = 有人偷改了拷贝）
node "$GF/tools/hgf-sync.mjs" <项目目录>           # 覆盖到最新并写 lock
```

引擎根自己还有两条：

```bash
"$HGF" check             # 所有模板漂移检查
"$HGF" sync              # 刷进所有模板
"$HGF" release           # 同步 + 全量单测 + 浏览器验收（红了不许提交）
"$HGF" release --no-e2e  # 没开 dev server 时用
```

跑不过 = 这次框架改动不兼容，回滚框架或改项目适配代码，不要强推。
不要把最新版自动灌进所有旧项目；升级永远是项目主动行为。

## D. 架构红线（改框架或加模板前先读）

```bash
"$HGF" arch                          # 引擎根 + 全部模板
node "$GF/tools/validate-architecture.mjs" <项目目录>   # 只查一个项目，违规 exit 1
```

| 层 | 不许 import |
|---|---|
| `core / app` | Phaser、Three、React、RexUI、Zustand、Motion、Tailwind、DOM API |
| `platform` | 引擎与 UI 库（浏览器 API 豁免：storage / safe-area） |
| 模板游戏代码 | 绕过适配层直接摸引擎（`three` 只许在 `game/scene/`；`phaser4-rex-plugins` 只许装配入口） |

红线：

- 不手改项目里的 `src/framework/hgf/`；改库回引擎根、提版本、同步。
- 不把 `technical-preferences.md` 里 `/setup-engine` 填好的引擎与输入配置回退为模板默认值。
- 旧项目不跑同步命令，就不能声称它升级了。

已知大坑速查（详见引擎根 `docs/`）：RexUI 10 个陷阱（docs/03）、Container hitArea 与渲染原点
不一致（docs/06 第 1 条）、StrictMode 解绑 store（docs/07）、`Vector3.project` 不更新相机
矩阵（spike-c）。

## 不许破的几条

1. 玩法规则只在 `domain/`；页面/组件里出现 `coins -= x`、`stock[id] += y` 就是错。
2. UI 只 dispatch；页面自己不算钱、不拼「万/亿」。
3. 颜色/字号只从主题出（`theme/tokens.ts` 或 Tailwind `@theme`），不硬编码。
4. 不新增全局单例；共享的东西放 runtime 或 platform。
5. 不改项目里的 `src/framework/hgf/`；改库回引擎根、提版本、同步。
6. 存档加字段不用迁移；改字段名/语义必须写迁移并升 `VERSION`。
7. 广告发奖走 `RewardGate.claim()`，内购发货走 `deliverOnce()` 且只看 `resultCode`。
8. 静态表 `game-data.ts` 运行时只读；`Object.freeze` / `as const`。
9. 新页面/面板必须挂进 `scripts/verify.cjs` 断言并补截图；提交前 vitest + verify + build 全绿。
10. 面向用户的输出默认简体中文；命令、路径、代码标识符、状态 token 保持原文。
