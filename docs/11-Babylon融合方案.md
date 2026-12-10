# 11 · Babylon 融合方案（render-babylon）

> 状态：**方案定稿，未开工**。阶段 0 是两个 spike，阶段 1 才动 `framework/hgf/`。
> 目标：让 Babylon 成为 HGF 的**第三个渲染后端**，不是第二套框架。
> 行号基于当前工作树（含 `game-data` 拆分的未提交改动），改代码前以函数名为准。

## 0. 一句话

```text
framework/hgf/
  core/ app/ platform/          ← 不变
  render-phaser/                ← 不变
  render-three/                 ← 不变
  render-babylon/               ← 新增，只放引擎适配
  ui-react/ ui-rex/             ← 不变
```

游戏场景、HUD、数值**永远留在模板层**（`templates/babylon_wave/src/game/scene/` 等），
不进 framework。原生 DOM UI 第一版也留在模板层，等第二个原生 DOM 模板出现再抽 `ui-dom/`。

## 1. 为什么不做成顶层 framework/babylon

工厂现成的同步与校验机制全部按"framework 子目录 = 一层"写死：

| 机制 | 位置 | 对新增目录的假设 |
|---|---|---|
| 同步与漂移检测 | `tools/hgf-sync.mjs:30` `RENDERER_DIRS` | 目录名即渲染基座标识 |
| 模板按需裁剪 | `tools/new-game.mjs:168` `ALL_RENDERER_DIRS`、`:176` `ENGINE_ONLY_FILES` | 白名单裁剪 |
| 分层校验 | `tools/validate-architecture.mjs:40-49` `layerOf`、`:55-63` `ALLOWED` | 目录前缀 = 层名 |
| 浏览器验收 | `tools/hgf-release.mjs:101` 自动发现 `templates/*` | 有 `package.json` 就纳管 |
| i18n 检查 | `tools/i18n-lint.mjs:44` 同上 | 同上 |

新建 `framework/babylon/` 等于再维护一套同步、版本锁定、依赖规则、smoke。
放进 `framework/hgf/render-babylon/` 则复用全部现有机制，只需登记目录名。

## 2. 先决条件：把基线刷绿 —— ✅ 已达成

```bash
node tools/hgf-sync.mjs --all --check    # ✅ 4 个模板无漂移
node tools/validate-architecture.mjs     # ✅ 工厂 + 4 个模板分层合规
npx vitest run                           # ✅ 187 条全绿（11 个文件）
```

刷绿时修掉的问题（都在同一次提交里）：

- `taptap.test.ts` 缺 `// @vitest-environment jsdom`，在 node 环境里 `window is not defined`
- 那条"show 失败后重试一次"写死了微任务层数（`await Promise.resolve()` 两次），
  改成 `vi.waitFor` 等真实调用次数
- `taptap.ts` 与 `leyuan233.ts` 的渠道更新同步进四个模板的框架拷贝
- `game-data` 拆分成 `data/**` 聚合入口（`game-data.ts` 只做 `export *`）

## 3. 阶段 0：两个 spike（不进 framework）

### 为什么拆成两个

第一款 Babylon 模板会同时换**渲染后端**和**UI 技术栈**（React → 原生 DOM）。
一次换两样，spike 失败时无法归因。拆开跑：

| spike | 目录 | 端口 | 验什么 | 结论决定什么 |
|---|---|---|---|---|
| d1 | `spikes/spike-d1-dom-hud/` | 5383 | `three_wave` 的 HUD 改原生 DOM：binder、弹窗、toast、飘字 | 原生 DOM 够不够用；够用则 `ui-dom` 的抽象需求从哪来 |
| d2 | `spikes/spike-d2-babylon-host/` | 5382 | Babylon 宿主 9 项（见下） | Babylon 有没有 Three 给不了的东西 |

端口 5191/5192/5195 被旧 spike 占，5193/5194/5196/5199 是模板。
**5197/5198 实测已被本机其他项目占用**（`lsof -nP -iTCP:PORT -sTCP:LISTEN` 确认），
所以新 spike 用 5380+。新建模板/开端口前先查占用，别只看文档里列过的号。

**为什么放 `spikes/` 不放 `templates/`**：`hgf-release.mjs`、`hgf-sync.mjs`、
`validate-architecture.mjs`、`i18n-lint.mjs` 都是"下有 `package.json` 或 `src` 就纳管"。
spike 放进 `templates/` 会被 `pnpm release` 当正式模板验收，没有端口和 verify 就记 ❌。
工厂已有惯例：`spikes/spike-{a,b,c}` + `RESULTS.md` + `scripts/verify.cjs`。

### d2 的 9 项验收

沿用 `spikes/spike-b-react-three/RESULTS.md` 的写法（矩阵 + 关键结论 + 踩坑）：

1. `Engine` + `Scene` 初始化，容器内只有 1 个 canvas
2. **单 render loop**：整个页面只有 Babylon 自己的循环，没有第二个 `requestAnimationFrame`
3. `ResizeObserver` 改尺寸，`engine.resize()` 后画面不糊
4. `dispose()` 后 canvas 移除、GPU 资源释放（连续挂卸 5 次，`engine.getLoadedTexturesCache()` 不增长）
5. 拾取：`scene.pick(x, y)` 命中命名 mesh
6. `Vector3.Project` 的 3D → 屏幕坐标，与 DOM 覆盖层对齐（`camera.getViewMatrix()` 先更新，同 Three 的 `updateMatrixWorld` 坑）
7. `thinInstances` + 实例颜色（对应 Three 的 `InstancedMesh`）
8. 统计：`scene.getActiveMeshes()` / `engine.getFps()` / draw call 数
9. HMR 不产生第二个 `Engine`（`import.meta.hot.dispose(() => host.dispose())`）

### d1 的最小范围

把 `three_wave` 的 `HighwayHud.tsx`（328 行）、`HomeScreen.tsx`（357 行）、
`LocaleToggle.tsx`（33 行）改写成原生 DOM + TS，保持 `data-testid` 与
`verify.cjs` 的选择器不变，让现有断言能跑。**不动引擎、不动 framework。**

## 4. 阶段 1：`render-babylon/` 的产品化 —— 🟡 框架模块已完成

**已落地（本次）：** `framework/hgf/render-babylon/` 五个文件 + README，
并已登记进 `hgf-sync` / `new-game` / `validate-architecture`。
spike-d2 现在**直接 import 框架模块**（删掉了本地的 `babylon-host.ts`），
所以"验过的代码"就是框架里的代码，11/11 仍然通过。

**未做：** 模板 `templates/babylon_wave/`（这一步才需要决定 UI 层用原生 DOM 还是 React）。

### 目录与职责

```text
framework/hgf/render-babylon/          ✅ 已建
  babylon-runtime.ts       # Engine / Scene / Camera / 主循环 / resize / visibility / dispose
  babylon-input.ts         # scene.pick + projectToScreen（自带 Culling/ray 副作用 import）
  babylon-fallback.ts      # WebGL 探测 + 降级占位（复制 three-fallback 的判断，不 import render-three）
  babylon-diagnostics.ts   # fps / activeMeshes / textures；draw call 走懒加载的 createDrawCallCounter
  babylon-disposal.ts      # 只清场景内容（切关卡）/ 释放单个 mesh
  README.md                # 体积、三个坑、边界、分层
```

命名跟现有惯例对齐（`three-runtime.ts` / `three-input.ts` / `three-fallback.ts`）。
不要叫 `engine-host.ts`——那会让人以为工厂有引擎抽象层，实际没有。

`babylon-fallback.ts` 必须**复制** WebGL 探测逻辑，不能让 `render-babylon` import `render-three`：
babylon-only 项目里 `render-three` 会被裁掉，import 直接编译炸，还要额外改 `ALLOWED`。

### 模板

```text
templates/babylon_wave/
  src/game/data/**            # 数值（从 three_wave 复制，换皮换数）
  src/game/domain/**          # 玩法规则（同上）
  src/game/scene/**           # Babylon 场景：公路炮台、敌人、BOSS
  src/ui/**                   # 原生 DOM HUD / 首页 / 结算
  src/main.ts                 # 装配
  scripts/verify.cjs          # Playwright 验收
  vite.config.ts              # 端口 5384（spike 用 5382，避开；开之前先 lsof 查）
```

第一版从 `three_wave` 复制玩法，只换渲染与 UI——这样 `verify.cjs` 的断言可以平移，
diff 能直接看出是渲染层的问题还是玩法的问题。

### 工具链登记（必须与目录创建同一个提交）

漏掉任何一处，`render-babylon` 会进每个模板并让 4 个模板全报漂移。

| 文件 | 位置 | 改什么 |
|---|---|---|
| `tools/hgf-sync.mjs` | `:30` | `RENDERER_DIRS` 加 `'render-babylon'` |
| | `:92` | `OPTIONAL_DIRS` 自动跟随（`[...RENDERER_DIRS, 'ui-react']`），不用改 |
| | `:101` | 若加 `ui-react/babylon-host.tsx`，`OPTIONAL_FILES` 加一条 |
| `tools/new-game.mjs` | `:168` | `ALL_RENDERER_DIRS` 加 `'render-babylon'` |
| | `:176` | `ENGINE_ONLY_FILES` 加 `ui-react/babylon-host.tsx`（如果做 React 宿主） |
| | `TEMPLATE_META` | 新模板 `renderers` / `keepFrameworkDirs` / `devPort` / `doc` |
| | `:331-336` | 名称替换表加 `'babylon-wave-template'` |
| | `buildAgents` | 原生 DOM 模板要删掉 React 专属条款（规则 16 那类） |
| `tools/validate-architecture.mjs` | `:34` | `FORBIDDEN.engine` 加 `/from ['"]@babylonjs/` |
| | `:40-49` | `layerOf` 加 `render-babylon` |
| | `:55-63` | `ALLOWED` 加 `'render-babylon': ['core','app','platform']` |
| | `:164-178` | 规则 3 从 `projectName === 'three_ui'` 硬编码改成**声明式引擎白名单**（现在 `three_wave` 就没被覆盖） |
| `docs/00-框架方案.md` | `:97-100`、`:106-109`、`:171-211`、`:355-357` | 分层图、依赖图、目录树、主循环表 |
| `docs/08-Factory工具链.md` | `:43`、`:97` | 渲染基座说明 |
| `README.md` | `:73-76` | 目录树 |
| `AGENTS.md` | 规则 17 | "Three 只有一个 rAF" → "渲染宿主只有一个循环" |
| `skills/h5-game-factory/` | `SKILL.md`、`references/templates.md` | 模板枚举从 4 个变 5 个 |

### 好消息：登记同提交就不漂移

`hgf-sync.mjs:143` 的 `shouldSkip` 会从源与目标两侧同时排除未登记的目录，
`hashTree` 只算目标里已有的文件。所以**目录 + `RENDERER_DIRS` 同一个提交**时，
现有 4 个模板的 `--check` 保持绿。反过来，先建目录后登记，4 个模板立刻全红。

## 5. P0：lock 的 `renderers` 词汇必须统一 —— ✅ 已修

**症状**（修之前实测复现）：`babylon_wave` 第一次 sync 就会被删掉渲染层。

```text
new-game.mjs:64-65 / :345   写的是引擎名   renderers: ['three', 'react']
hgf-sync.mjs:113            只认目录名     OPTIONAL_DIRS = ['render-phaser','render-three','ui-react']
结果                        过滤后 [] → 删 render-three
                            ui-react/three-host.tsx 还 import 已删除的 ../render-three/three-runtime
```

**修法**（两条都做了）：

1. `new-game.mjs` 的 lock 直接抄 `keepFrameworkDirs`（`lockRenderersOf`），
   不再维护第二个词汇表——两个列表就是上次漂移的来源。
2. `hgf-sync.mjs` 加 `LEGACY_RENDERER_ALIASES` 兼容映射
   （`three → render-three`、`react → ui-react` 等），旧项目不会因词汇不一致而丢目录；
   "非空但全部无法识别"时退回目录探测。

**顺带修掉的两个同源问题**（都是 `new-game` 与 `hgf-sync` 对同一个目录认知不一致）：

- `ui-rex` 加进 `RENDERER_DIRS`：之前 `new-game` 裁掉它、`hgf-sync` 又当框架文件补回来，
  新项目首次 `--check` 必红。
- 同步后补删改用 `OPTIONAL_DIRS` 而不是 `RENDERER_DIRS`，并在补删时一并处理
  `OPTIONAL_FILES`：否则 `ui_flat`（无 React 依赖）会残留 `ui-react/three-host.tsx`，
  `tsc` 报 `Cannot find module 'react'` 与 `Cannot find module '../render-three/...'`。

**回归测试**：`tools/new-game-sync.test.ts`（5 条），覆盖 lock 词汇、
新项目首次 `--check` 无漂移、渲染目录不被误删、零引擎模板、旧 lock 兼容。

**新模板的契约**：`babylon_wave` 的 `keepFrameworkDirs` 写
`['render-babylon', 'ui-react']`（如果做 React 宿主）或 `['render-babylon']`（原生 DOM），
lock 会自动得到 `['render-babylon', ...]`。**不要**写 `renderers: ['babylon']`——
那个字段现在没有手写入口了。

## 6. P1：`ui-dom` 的时机

第一版**不建** `framework/hgf/ui-dom/`。HUD、血条、金币、技能按钮、结算弹窗都跟具体游戏强绑定，
先放 `templates/babylon_wave/src/ui/`：

```text
Hud.ts  HomeScreen.ts  Overlay.ts  dom-utils.ts
```

出现**第二个**原生 DOM 模板，且 binder / toast / overlay 明显重复时，再提升为
`framework/hgf/ui-dom/`（`binder.ts` / `events.ts` / `toast.ts` / `overlay.ts`）。
届时同样要在创建目录的同一个提交里登记进 `ALL_RENDERER_DIRS` 与 `RENDERER_DIRS`。

## 7. P1：plugin 副本

`Game-Studios-Plugin-main/engines/hgf-web/` 是工厂的 vendored 副本，**已经和 GitHub 上的
`cdmstrong/Game-Studios-Plugin@main` 双向漂移**：

| 方向 | 内容 |
|---|---|
| 只在 GitHub | `engines/hgf-web/AGENTS.md`、`engines/hgf-web/skills/`、`tools/ccgs-sync.*`、四个模板的 `game-data` 拆分（30 文件）、`ui_flat/tests/e2e` |
| 只在工厂 | `docs/engine-reference/hgf-web/ENGINE-CHANNEL.md`、`three_ui` 的 `pages/scenes/theme`、`three_wave/src/game/pages`、`docs/references` |

结论：**不能"把工厂工作树整目录拷过去"**，会丢 GitHub 那 32 项。`render-babylon` 进 plugin 的时机：

1. 工厂侧阶段 1 完成、`pnpm release` 绿
2. 单独一次提交，只同步 `framework/hgf/` + `templates/babylon_wave/` + `tools/`
3. 同步时把 P0 的 lock 修复带上（plugin 的 `new-game.mjs` 有同样的 bug）

## 8. 不做什么

| 不做 | 原因 |
|---|---|
| `framework/babylon/` 顶层框架 | 复用不了同步 / 校验 / 版本锁定，等于两个小框架互相认亲 |
| 引擎抽象层（`IEngine` / `RenderBackend` 接口） | 只有两个后端，抽象成本高于收益；`render-*` 各自独立即可 |
| Babylon GUI 替代 DOM | H5 上 DOM 更省、可访问性更好、和现有 `data-testid` 验收链一致 |
| 把 `three_wave` 改造成 Babylon | 模板是"复制后改皮"，不是"原地换引擎"；`three_wave` 保持 Three |
| 删 `render-three` | 两个后端并存，模板按需裁剪 |

## 9. 验收清单

阶段 0：

```bash
cd spikes/spike-d2-babylon-host && npm install && npx vite --port 5382
node scripts/verify.cjs          # 9 项全绿，结果写 RESULTS.md
```

阶段 1：

```bash
node tools/hgf-sync.mjs --all --check     # 4 个旧模板无漂移（新增目录不应影响它们）
node tools/validate-architecture.mjs      # 工厂 + 5 个模板分层合规
npx vitest run                            # 域层单测全绿
node tools/new-game.mjs --template babylon_wave --out ../t --name "测试" --no-git
node tools/hgf-sync.mjs ../t --check      # 新项目首次 check 必须绿（P0 的回归测试）
cd templates/babylon_wave && npx vite --port 5384 && node scripts/verify.cjs
```

## 10. 参考事实

| 项 | 值 |
|---|---|
| Babylon 版本 | `@babylonjs/core` 9.39.0（npm latest） |
| 许可 | Apache-2.0 |
| 包体积 | unpacked 75 MB（对比 three 21 MB）→ **必须按子路径 import**（`@babylonjs/core/Engines/engine`），否则 tree-shaking 失效 |
| 本机环境 | Node 22.22.2 / npm 10.9.7 / Chrome 已装（Playwright 用 `channel: 'chrome'`） |
| registry | `https://registry.npmmirror.com` |
| 实测产物 | 按子路径 import + `manualChunks` 后 **1,693 KB（gzip 403 KB）**，见 `spikes/spike-d2-babylon-host/RESULTS.md` |

### 阶段 0 的结论（2026-12-09）

d2 已跑通 **11/11**，9 项全部验证（第 9 项 HMR 待人工改文件确认）。
三个必须带进 `render-babylon/` 的坑：

1. **`import '@babylonjs/core/Culling/ray'`**：不 import 它，`scene.pick()` 静默返回
   `hit=false`，不报错。`createPickingRay` 才会抛错。
2. **投影不能缓存**：`engine.getRenderWidth()` 首次 resize 前可能是 0，
   投影得到 `NaN`；`scene.pick` 拿到 `NaN` 同样静默不命中。必须按需实时算 +
   先 `scene.updateTransformMatrix()`。
3. **`StandardMaterial` 没有 `useVertexColor`**：thinInstance 的 color buffer 自动生效。

体积上 Babylon 比 Three 大一档（1.7MB vs ~0.6MB），H5 手机端要把它放进
`manualChunks` 并接受首屏多 400KB gzip；这是选 Babylon 的真实代价，写进 ADR。
