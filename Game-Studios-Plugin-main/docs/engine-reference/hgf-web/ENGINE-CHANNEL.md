# HGF-Web 引擎通道（各 skill 共用）

Last verified: 2026-12-09

这是 plugin 内所有 skill / agent 处理 **HGF-Web（H5 小游戏）** 时的唯一引擎真相。
凡是 skill 正文里写"按引擎选择"的分支，HGF-Web 一律以本文为准；本文没写的，
去 `rules/hgf-web/*.md` 与 `engines/hgf-web/` 里找，**不要凭模型记忆编 HGF API**。

## 0. 什么时候算 HGF-Web 项目

读 `.studio/technical-preferences.md` 的 `- **Engine**:` 一行：

- 值是 `HGF-Web` → 本文全文适用。
- 项目根有 `hgf_lock.json` 或 `package.json` + `src/framework/hgf/` → 同上（即使
  preferences 还没填）。
- 都不是 → 本文不适用，按该 skill 的 Godot / Unity / Unreal 分支走。

## 1. 引擎事实

| 项 | 值 |
|---|---|
| 引擎 | HGF-Web（plugin 内置，**不是**外部安装的引擎） |
| 运行时版本 | 引擎根 `framework/hgf/HGF_VERSION.txt`（当前 0.1.0）；项目里看 `hgf_lock.json` 的 `frameworkVersion`（生成器同时写 `template` / `templateLabel` / `renderers` / `syncedAt` / `source` / `frameworkHash`） |
| 语言 | TypeScript（strict） |
| 构建 | Vite |
| 技术栈 | Phaser 4 + RexUI / Three.js / React 19（按模板） |
| 交付 | 只做 Web / H5；不导原生 PC / console |
| 知识风险 | 恒为 LOW —— "最新 API"就是 `engines/hgf-web/framework/hgf/` 里的代码，**禁止 WebSearch 猜 HGF API** |

## 2. 五形态与四模板

| 形态 | 例子 | 模板 |
|---|---|---|
| 1 纯 2D 玩法 | 消除、塔防、2D 经营 | `ui_flat`（Phaser 4 + RexUI） |
| 3 3D 场景 + 2D 界面 | 超市经营 | `three_ui`（Three + React DOM） |
| 3/4 波次射击 | 坦克、波次射击、塔防 | `three_wave`（Three + React DOM） |
| 5 纯文字数值 | 放置、文字冒险、数值模拟 | `text_idle`（React DOM，零引擎） |

口诀：**2D 的东西是 UI 就别上 Phaser；只有 2D 对象参与玩法才值得上引擎。**
**有波次/敌人推进/射击/塔防 → 直接用 `three_wave`，不要从 `three_ui` 从零搭。**

形态 2（3D 场景 + 2D 弹幕）没有模板。

## 3. 项目怎么来（不要从空 `src/` 脚手架）

```bash
HGF="${CLAUDE_PLUGIN_ROOT}/skills/h5-game-factory/scripts/hgf.sh"
"$HGF" factory                                   # 打印引擎根
"$HGF" new <模板> <目标目录> "<游戏名>" [--no-git]  # 目标必须是空目录/不存在
cd <目标目录> && npm install
"$HGF" arch <项目目录>                            # 分层校验（也可在引擎根跑）
```

`new-game.mjs` 做的事：复制模板 → 从引擎根拷框架（按模板白名单裁剪渲染基座）→
替换游戏名 → 写 `tsconfig.base.json` 的 extends → 写 `hgf_lock.json` →
生成项目级 `AGENTS.md` → 可选 `git init` + 首次提交。**它不装依赖。**

生成后再跑 `/game-studios-init` 注入 `.studio/`、rules、agents。
`new-game` 先、`init` 后，这个顺序不要颠倒（init 是幂等叠加，不会覆盖已生成的 `AGENTS.md`）。

> `hgf.sh` 里还有 `ccgs-*` 命令、`new --ccgs`，`docs/HARNESS.md` 也整篇在讲 CCGS
> harness。**这些都已失效**：`engines/hgf-web/` 里没有 `ccgs/` 也没有
> `tools/ccgs-sync.mjs`，调用必然报错。见到就当没看见，不要照着做。

## 4. 目录与代码归属

```
<项目>/
├── src/
│   ├── framework/hgf/        # 运行时框架拷贝 —— 禁止手改（见 §8）
│   ├── app/                  # React 模板：game 单例在 React 之外创建
│   ├── game/
│   │   ├── data/             # 全部数值（game-data.ts 为聚合入口），运行时只读
│   │   ├── domain/           # 玩法规则、do_*、存档字段 —— 规则只写这里
│   │   ├── pages/            # Phaser 页面（形态 1），继承 BasePage
│   │   ├── scene/            # Three 场景（形态 3/4）
│   │   └── i18n-dict.ts      # 新增文案补这里
│   ├── ui/                   # React 面板（形态 3/4/5）
│   ├── scenes/               # Phaser 装配层（形态 1/3）
│   ├── theme/tokens.ts       # 配色字号（形态 1/3）；React 模板用 src/index.css 的 @theme
│   └── probe/                # 调试/验收探针（形态 1）
├── public/                   # 静态资源：assets/、fonts/、favicon
├── tests/unit/               # 域层单测（three_wave 目前没有）
├── scripts/verify*.cjs       # 浏览器验收（Playwright）
├── hgf_lock.json             # 框架版本锁
└── AGENTS.md                 # 项目规矩（生成器写，不要重写）
```

依赖方向（`validate-architecture.mjs` 用它钉死分层）：

```
domain（规则）← data（数值表）← 页面/UI 只读它们
页面/UI → runtime.dispatch(command) → domain 变更 → runtime 同步 → UI 重读
```

| 层 | 不许 import |
|---|---|
| `core / app` | Phaser、Three、React、RexUI、Zustand、Motion、Tailwind、DOM API |
| `platform` | 引擎与 UI 库（浏览器 API 豁免：storage / safe-area） |
| 模板游戏代码 | 绕过适配层直接摸引擎（`three` 只许在 `game/scene/`；`phaser4-rex-plugins` 只许装配入口） |

## 5. 硬规则（改任何代码前必读 `rules/hgf-web/*.md`）

| 文件 | 管什么 |
|---|---|
| `hgf-architecture.md` | 规则只在 domain；UI 只 dispatch；不新增全局单例；data 只读；不改 framework；存档迁移 |
| `hgf-ui.md` | 数字走 `formatNumber()`；颜色字号走 theme；Container 输入用独立 Rectangle；Scene 子类方法不能叫 `create`；字体先 `fonts.load()` 再等 ready；React 单例在 React 外、cleanup 只 `stopSession()` 不 `destroy()`；Three 只有一个 rAF；每帧读 `getSnapshot()` |
| `hgf-qa.md` | 新页面挂 smoke 断言 + 截图；提交前 vitest + verify + build |
| `hgf-monetization.md` | 广告发奖走 `RewardGate.claim()`；内购发货走 `deliverOnce()` 只看 `resultCode`；发奖幂等 |

**当前 plugin 内置的渠道 provider 只有一个**：`platform/providers/leyuan233.ts`。
`platform.ts` 的 `PlatformName` 类型声明了 `'browser' | 'taptap' | 'leyuan233' | 'mock'`，
但 **`taptap` 的实现文件不在 plugin 的 `engines/hgf-web/framework/hgf/` 里**
（上游工厂仓库有 `taptap.ts`，尚未同步进来）。看到 `taptap` 这个名字不要假设它可用；
接入前先确认 `platform/providers/` 下是否已有对应文件。

**存档是明文的**：`platform/storage.ts` 直接 `JSON.stringify` 后写 `window.localStorage`
（键前缀 `hgf:`，游戏再叠自己的前缀如 `ui-flat:` / `three-ui:` / `mayor:`）。
没有加密、校验和或签名——单机 H5 游戏把它当作"已接受风险"，但**绝不能**让存档里的
一个标志位决定付费权益；权益由渠道 provider 的回调结果决定。

## 6. 命令与端口（每个 skill 的"跑一下"都用这一套）

| 模板 | dev 端口 | verify 环境变量 | 设计分辨率 | verify 脚本 |
|---|---|---|---|---|
| `ui_flat` | 5193 | `UI_FLAT_URL` | 720×1280 | `verify.cjs` + `verify-save.cjs` |
| `three_ui` | 5194 | `THREE_UI_URL` | 1280×800 | `verify.cjs` |
| `three_wave` | 5199 | `THREE_WAVE_URL`（回落 `THREE_UI_URL`） | 652×1156 | `verify.cjs` |
| `text_idle` | 5196 | `MAYOR_URL` | 420×860 | `verify.cjs` |

```bash
npm install                       # 走项目 .npmrc（npmmirror）
npx tsc --noEmit                  # 类型必须干净
npx vite --port <端口> --strictPort &   # dev server；verify 不自带 server（three_wave 的 spawn 命中数是 __HW_TEST__.spawnAllTypes，不是起服务）
node scripts/verify.cjs           # 浏览器验收，必须全绿
npx vite build                    # 体积/产物
```

- **生成的项目没有 `package-lock.json`**：模板里有，但 `new-game.mjs` 的 `SKIP` 集合排除了它
  （连同 `node_modules` / `dist` / `shots` / `.git` / `hgf_lock.json`）。所以
  **首次必须 `npm install`，不能用 `npm ci`**——`npm ci` 需要 lockfile，会直接失败。
  装完依赖后项目自己就有 lockfile 了，之后 CI 里可以 `npm ci`。
- **`verify.cjs` 的退出码口径四个模板不一致**（实测）：

  | 模板 | 退出码 0 的条件 | 页面错误怎么处理 |
  |---|---|---|
  | `ui_flat` | 断言全过 | `pageerror` / `console.error` 只打印 ⚠️ 警告，**不影响退出码** |
  | `text_idle` | 断言全过 | 同上 |
  | `three_ui` | 断言全过 **且** `pageErrors.length === 0` | 计入退出码；`console.error` 只警告 |
  | `three_wave` | 断言全过 **且** `pageErrors.length === 0` | 同上 |

  所以"verify 退出 0"**不等于**"页面没有报错"——`ui_flat` / `text_idle` 要自己读输出里的
  ⚠️ 行；反过来 `console.error` 在四个模板里都只是警告。

- **单测不在生成的项目里**：`vitest` 只装在引擎根（`engines/hgf-web/package.json`），
  项目 `package.json` 没有 vitest，也没有 vitest 配置。域层单测在引擎根跑：
  `cd engines/hgf-web && npx vitest run`（覆盖 framework + `templates/*/tests/unit/**`）。
  **three_wave 没有单测**，它的回归全靠 `verify.cjs`。
- **项目自己新增的单测怎么跑**（实测）：用引擎根的 vitest 二进制，把项目当 root——
  `cd <项目> && "<引擎根>/node_modules/.bin/vitest" run`，或
  `cd <引擎根> && ./node_modules/.bin/vitest run --root <项目>`。两种都能跑
  `tests/unit/*.test.ts` 并 import 项目源码。
  **不要**在引擎根里直接 `vitest run <项目里的文件>`——引擎根的 config 把 include
  限定在 `framework/**` / `templates/**/tests/unit/**` / `tools/**`，会报
  "No test files found"。
  **也不要**在生成的项目里 `npx vitest`——那里解析不到 vitest，npx 会去下载一个
  临时版本，版本与引擎根（5.1.2）不一致。
  项目里若写了 `vitest.config.ts`，它必须能 `import { defineConfig } from 'vitest/config'`；
  在项目内解析不到时 vitest 会在加载 config 时直接失败。
- **分层校验**：`node engines/hgf-web/tools/validate-architecture.mjs <项目目录>`。
- **i18n**：`node engines/hgf-web/tools/i18n-lint.mjs <项目目录>`（禁止把非字面量传给
  `t()`）、`i18n-check.mjs <项目目录> [--strict]`（漏翻检查）。
- **框架同步**：`node engines/hgf-web/tools/hgf-sync.mjs <项目目录> [--check]`。
- verify 脚本用 `playwright`（模板 devDependency），先试 `channel: 'chrome'`，
  失败回落内置 chromium；three 模板带 `--use-angle=swiftshader`。

## 7. 测试与取证（H5 没有"引擎二进制"，这一段替代各 skill 的 headless 口径）

| 层级 | HGF-Web 做法 |
|---|---|
| 逻辑断言 | 引擎根 `npx vitest run`（域层纯 TS，可注入 `now()` 拨钟） |
| 启动冒烟 | `npx vite build` 退出 0 + `verify.cjs` 首屏断言（`pageerror` / `console.error` 数为 0） |
| 场景加载 | `verify.cjs` 会真的把页面/场景装配起来；这等价于 Godot 的 scene-load smoke |
| 玩起来 | `node scripts/verify.cjs`：Playwright 驱动**真实输入**（`page.mouse` / `page.click` / `page.keyboard` / `page.touchscreen`），读 `window.__*__` 探针断言结果 |
| 视觉取证 | `page.screenshot()` → `shots/*.png`（verify 已内置），或自写 Playwright 脚本按 BEFORE/ACTION/AFTER 截帧序列 |
| 手机视口 | 模板 verify 本身就是手机竖屏视口；需要时另开 `deviceScaleFactor: 2` 与 `hasTouch: true` 的 context |

**时间控制（对应 Godot 的 `--fixed-fps`）**：HGF 的时间源是可注入的——
`GameRuntime` 收 `now?: () => number`，`Clock.advance(deltaMs)` 按固定步长切分
（单帧上限 50ms）、`runtime.runSteps(n)` 可直接推进 n 步。脚本化测试要定步长时，
用 `page.evaluate` 调 `runSteps`，或用 Playwright 的 `page.clock`（模板装的是
`playwright ^1.65.1`，支持 `clock.install / pauseAt / runFor / fastForward`）。
**不要用 `waitForTimeout` 当"等游戏推进"的手段来下结论**——那取决于机器速度。

**脚本化输入缝（对应 Godot 的 scripted input seam）**：模板已有两种，扩展时沿用：
- `window.__<GAME>__` 只读探针（如 `__SPIKE_UI_FLAT__`、`__THREE_UI__`、`__GAME__`、
  `__FONTS_OK__`）：每帧/每次变更把快照写上去，脚本读它断言。
- `window.__HW_TEST__` 验收钩子（three_wave）：`grantExp()`、`spawnAllTypes()`、
  `realtimeStats()` 等，**只给 verify 用，UI 不暴露**。
- DOM 元素挂 `data-testid="..."`（React 模板），脚本用 `page.click('[data-testid=...]')`。
- Phaser 画布上的按钮没有 DOM：按设计坐标换算成屏幕坐标再 `page.mouse.click`
  （`rect.width / 设计宽度` 得出 scale）。

## 8. 改框架 / 升级

`src/framework/hgf/` 在项目里是**只读拷贝**。要改运行时：

```bash
# 在 plugin 的 engines/hgf-web/ 里改 framework/hgf/
node tools/hgf-sync.mjs <项目目录> --check   # 只看漂移
node tools/hgf-sync.mjs <项目目录>           # 覆盖到最新
node tools/hgf-release.mjs [--no-e2e]        # 同步 + 全量单测 + 浏览器验收
```

改项目里的拷贝会被 `--check` 查出漂移。

## 9. 美术与音频

- **美术落位**：生成/绘制的图先落 `assets/art/**`（走 `/asset-generate` 的清单），
  再**复制**进项目的 `public/assets/`（或模板的 `public/`）。domain 层永不 import 图片。
  模板的 `public/` 现在只有 `favicon.svg` 和 `fonts/NotoSansSC-{Regular,Bold}.otf`。
- **字体**：模板已自带 Noto Sans SC 并用 `@font-face` 声明；main 入口用
  `document.fonts.ready` + `fonts.check()` 写 `window.__FONTS_OK__`。
  **新增字体必须自己打包**（浏览器没有系统字体兜底）——这是 `/web-export` 的职责。
- **音频**：框架里没有音频服务——没有总线、没有流式播放、没有遮挡/距离衰减。
  `three_wave` 自己在 `src/ui/HighwayView.tsx` 里用 `AudioContext` + 振荡器合成 BGM；
  形态 1/2 该用 Phaser Audio。原则：**只有一个播放器**，不许两边同时开。
  模板里没有音频资源文件（音频文件按美术同样的方式放 `public/`）。

## 10. H5 特有的验收口径

- **浏览器没有系统字体兜底**：任何要显示的文字，其字形必须来自打包进项目的字体。
- **竖屏手机视口是主战场**：模板设计分辨率都是竖屏/方屏，桌面只是附带。
- **触摸是主输入之一**：核心操作不许只能靠鼠标悬停或右键。
- **包体**：手机要真能下载，`vite build` 后看产物体积，别把几十 MB 资源塞进首屏。
- **首屏**：单线程静态服务器被并发大资源打满时表现和坏包一样（空白 canvas）。
  一次只服务一个页面。

## 11. 没有的东西（别假设存在）

- 没有引擎二进制、没有编辑器、没有 GUI 测试运行器 —— 一切靠 `npx` / `node`。
- 没有引擎专属 specialist agent。路由：`h5-game-factory` skill + `rules/hgf-web/*`
  是唯一真相；代码按 §4 的目录归属分给 `gameplay-programmer`（domain）、
  `systems-designer`（data）、`ui-programmer`（`src/ui` / `src/game/pages`）、
  `technical-artist`（`src/game/scene`）。
- 没有物理后端、没有引擎内建渲染管线配置、没有 LOD / occlusion 系统、没有音频总线。
- **没有 Gamepad 支持**：`framework/`、`templates/`、`tools/` 里都没有接 Gamepad API；
  `technical-preferences.md` 的 `Gamepad Support` 如实写 `None`。
- `three_wave` 没有域层单测；`text_idle` 没有 e2e 目录。
- plugin 自带的 `blender`、`open-design-windows` MCP 不可用时，与 HGF 流程无关，
  不要因为它们去改 HGF 步骤。
