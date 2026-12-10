# 08 · Factory 工具链（Phase 3）

> 状态：**完成**。四个工具全部可用，且都经过"故意破坏"验证。

## 一句话流程

```bash
# 改了 framework/ 之后：
pnpm sync:fix        # 1. 刷进所有模板
pnpm release         # 2. 同步检查 + 113 单测 + 浏览器验收，红了不许提交
pnpm arch            # 3. 分层校验（也可以挂在 release 前）
```

# 新建一款游戏

```bash
pnpm new --template ui_flat --out ../my-shop --name "灵茶小铺"
pnpm new --template three_ui --out ../my-3d --name "三维杂货铺"
```

生成的内容（三条都实测过）：

```text
my-shop/
├── src/framework/hgf/    框架拷贝（按模板白名单裁剪，不用的基座不存在）
├── src/game/…            模板的玩法与页面
├── tsconfig.base.json    随项目复制（脱离工厂也能 tsc）
├── AGENTS.md             项目级规矩：改哪几个文件、跑什么测试
├── hgf_lock.json         框架版本 + 模板 + 哈希
└── package.json          依赖就绪，npm install 即可跑
```

## 各工具

### `tools/hgf-sync.mjs` · 同步与漂移检测

```bash
pnpm sync              # --check：只比对，退出码非 0 = 有漂移
pnpm sync:fix          # 覆盖所有模板 + 更新 lock
node tools/hgf-sync.mjs <项目> --check   # 只查一个项目
```

- 按模板声明的渲染基座比对：`ui_flat` 缺 `render-three` **不算**漂移
- 框架里删掉的文件，同步时在拷贝里也删掉
- lock 记录 `frameworkVersion / renderers / frameworkHash / syncedAt`

**`renderers` 存的是框架目录名，不是引擎名。** 合法值：
`render-phaser` / `render-three` / `render-babylon` / `ui-rex` / `ui-react`（零引擎模板写 `[]`）。
`new-game.mjs` 直接用 `keepFrameworkDirs` 生成它，两个工具共用同一份词汇。

历史上这里写过 `['three', 'react']`（引擎名），`hgf-sync` 过滤后得到 `[]`，
新项目第一次同步就删掉了 `render-three`，而 `ui-react/three-host.tsx` 还 import 着它。
`hgf-sync` 现在带兼容映射（`three → render-three` 等），旧项目不会因为词汇不一致而丢目录；
回归测试在 `tools/new-game-sync.test.ts`。

**验证方式**：往拷贝里追加一行再跑 `--check`，能报 `内容不同：core/result.ts` 且 exit=1。

### `tools/new-game.mjs` · 脚手架

| 参数 | 说明 |
|---|---|
| `--template` | `ui_flat` 或 `three_ui` |
| `--out` | 目标目录（必须为空） |
| `--name` | 游戏名（替换到 `index.html` 标题与 AGENTS.md） |
| `--no-git` | 跳过 git init |

要点：

- **框架永远从工厂根拿**，不信任模板里的拷贝
- 渲染基座用**白名单**裁剪（`keepFrameworkDirs`）：新增基座目录时不会因为忘记加删除列表而泄漏
- `tsconfig.base.json` 随项目复制并把 `extends` 改成本地路径——否则项目搬走后 `tsc` 直接报错（实测踩到）

### `tools/hgf-release.mjs` · 一键验收

```bash
pnpm release           # 同步检查 + 单测 + 浏览器验收
pnpm release:fast      # 跳过浏览器验收（CI 上没起 dev server 时用）
```

- 自动发现 `templates/` 下所有项目
- 自动从 `vite.config.ts` 读端口，dev server 没起会明确提示而不是乱跑
- 两个模板的 verify URL 环境变量**都传**，不冲突
- 末尾汇总，任一失败 exit=1

实测输出：

```text
=== 同步框架 ===     ✅ 无漂移
=== 域层单测 ===     ✅ 113 passed
=== 浏览器验收 ===   ✅ three_ui 13 项 / ui_flat 6+5 项
✅ 5 项全部通过
```

### `tools/validate-architecture.mjs` · 分层校验

```bash
pnpm arch
```

规则（违规即 exit=1）：

| 规则 | 说明 |
|---|---|
| `core / app / platform` 不 import 引擎与 UI 库 | Phaser / Three / Babylon / React / RexUI / Zustand / Motion / Tailwind |
| `core / app` 不碰 DOM API | `platform` 豁免（storage 与 safe-area 需要） |
| 层间依赖方向 | 只允许 `app → core`、`platform → core`、`render-* → core/app/platform`、`ui-react → …+render-three/render-babylon` |
| 模板游戏代码不绕适配层 | 任何带 `hgf_lock.json` 的项目，除框架拷贝 / `main.*` / `game/scene/` / `.d.ts` 外不许直接 import `three` 或 `@babylonjs/*`；`phaser4-rex-plugins` 只能走 `scenes/rex-ui.ts` |

**验证方式**：故意放两个违规文件（core 里用 `window`、UI 组件里 import three），全部被抓出；
删除后恢复全绿。第一次实现时两个违规都**漏报**了，根因是
`collectSources` 返回的路径相对 `src/` 而非项目根，`layerOf` 匹配不到——
修复方式是统一让所有路径相对**项目根**。

## 设计取舍

**为什么不用 submodule / monorepo 多包**：gf-factory 的结论直接继承——
单人规模下，"拷贝 + lock + 同步脚本"的维护成本最低，漂移靠 `--check` 兜底。

**为什么校验器手写而不用 dependency-cruiser**：
规则不到 6 条、路径结构固定，200 行正则比引一个解析器 + 配置文件更直白。
等规则超过 15 条再换工具。

**为什么 release 不做"尽力而为"**：跑不过 = 不能提交，所以任何失败都汇总后 exit 1，
不做部分通过。

## 下一步

Phase 4：`mix_canvas`（形态 2，双 canvas）+ 233 广告/内购渠道接入。

## 附：Claude Code skill（2026-11-27 增）

工厂已封装成 skill `h5-game-factory`（`~/.claude/skills/h5-game-factory/`）：

```bash
~/.claude/skills/h5-game-factory/scripts/hgf.sh factory    # 定位工厂
HGF=~/.claude/skills/h5-game-factory/scripts/hgf.sh
"$HGF" new ui_flat ../tea-shop "灵茶小铺"                   # 新建
"$HGF" verify ../tea-shop                                  # 跑该项目全部 verify
"$HGF" check / sync / release / arch                       # 工厂维护
```

skill 端到端演练（text_idle → npm install → tsc → verify 8 项）全部通过。
演练中抓到并修掉一个脚手架 bug：`ui-react/three-host.tsx` import three，
text_idle（零引擎）保留 runtime-store 却删 render-three 时必须**文件级**裁剪
（`ENGINE_ONLY_FILES` 白名单），目录级裁剪管不住跨目录依赖。
