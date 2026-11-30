# HGF Harness

本文说明 `h5-game-factory` 里两套“框架”的分工：

- **HGF 运行时框架**：`framework/hgf/`，负责游戏状态、tick、命令、存档、平台渠道、UI 绑定。
- **CCGS 开发 harness**：`ccgs/`，负责 AI 如何分析、设计、实现、验收、提交和同步项目。

两者不是替代关系。HGF 是给玩家跑的，CCGS 是给开发者和 AI 用的。

工厂还提供 `skills/h5-game-factory/`：这是 Claude Code 的 `/h5-game-factory` skill 源。
它和工厂一起版本化，`~/.claude/skills/h5-game-factory` 应当是软链接而不是副本。

---

## 1. 目录关系

```text
h5-game-factory/
├── framework/hgf/          # HGF 运行时框架，运行时真相
├── templates/              # ui_flat / text_idle / three_ui / three_wave
├── skills/
│   └── h5-game-factory/    # Claude Code skill 源（SKILL.md + references + scripts）
├── tools/
│   ├── new-game.mjs        # 生成新项目；--ccgs 时安装 harness
│   ├── hgf-sync.mjs        # 同步 HGF 运行时框架到游戏项目
│   ├── ccgs-sync.mjs       # 同步 CCGS harness 到游戏项目
│   ├── install-skill.sh    # 安装/更新 ~/.claude/skills/h5-game-factory 软链接
│   └── hgf-release.mjs     # 发布前同步 + 测试 + 浏览器验收
├── ccgs/                   # git submodule：cdmstrong/Claude-Code-Game-Studios
└── docs/HARNESS.md         # 本文
```

新游戏项目：

```text
my-game/
├── AGENTS.md               # HGF 游戏专属硬规则，项目拥有
├── CLAUDE.md               # HGF marker + CCGS marker 注入，自动生成
├── project.yaml            # CCGS 项目配置；已存在时不覆盖
├── docs/framework-lock.json# HGF/CCGS 版本锁定
├── .claude/                # CCGS harness 安装产物
├── studio-tests/           # CCGS harness 自测
├── src/framework/hgf/      # HGF 运行时框架拷贝
└── ...
```

---

## 2. 新项目流程

```bash
npm run new -- \
  --template text_idle \
  --out ../my-game \
  --name "我的游戏" \
  --ccgs \
  --profile minimal
```

`--ccgs` 会调用 `tools/ccgs-sync.mjs`，在 `AGENTS.md` 和 HGF 框架写入后，把 CCGS harness 安装到项目根目录。

`--profile` 只在新项目没有 `project.yaml` 时决定 `modes.rigor`；可选 `minimal`、`standard`、`full`。

如果新项目不需要 CCGS，去掉 `--ccgs`：

```bash
npm run new -- --template ui_flat --out ../my-game --name "我的游戏"
```

---

## 3. 版本锁定

每个安装过 CCGS 的游戏项目都有：

```text
docs/framework-lock.json
```

它记录：

- `hgf.version` / `hgf.commit`
- `ccgs.version` / `ccgs.commit`
- `ccgs.requestedRef`
- `project.profile`
- `project.language`

这是**项目主动升级**的基础：

- 旧项目不跑升级命令，就永远不会自动跟随 factory 主仓库的最新版本；
- 升级是一个显式动作；
- 回滚也是显式动作。

---

## 4. 同步命令

### CCGS harness

```bash
# 安装或升级到当前 ccgs submodule HEAD
node tools/ccgs-sync.mjs <project>

# 指定版本
node tools/ccgs-sync.mjs <project> --to hgf-ccgs-baseline
node tools/ccgs-sync.mjs <project> --to <commit-sha>

# 检查是否漂移（非 0 表示有变更）
node tools/ccgs-sync.mjs <project> --check

# 仅查看计划
node tools/ccgs-sync.mjs <project> --dry-run
```

### HGF 运行时框架

```bash
node tools/hgf-sync.mjs <project> --check
node tools/hgf-sync.mjs <project>
```

---

## 5. 升级/回滚策略

### 旧项目不升级

什么都不做。主仓库更新不会影响旧项目，因为每个项目有自己的 Git 仓库和 `framework-lock.json`。

### 旧项目升级到当前版本

```bash
node tools/ccgs-sync.mjs <project>
node tools/hgf-sync.mjs <project>
```

### 旧项目回滚到指定版本

```bash
node tools/ccgs-sync.mjs <project> --to <ccgs-commit-or-tag>
node tools/hgf-sync.mjs <project> --to <hgf-tag>
```

HGF 版本 tag 命名：

```text
hgf-v0.1.0
```

CCGS 版本使用 CCGS 仓库自己的 tag/commit。

---

## 6. 哪些文件能改，哪些不能改

### 游戏项目拥有

这些文件由游戏项目维护，`ccgs-sync` 不会覆盖：

- `AGENTS.md`
- `src/game/**`
- `src/ui/**`
- `src/framework/hgf/**`（由 `hgf-sync` 管理）
- `tests/**`
- `package.json`
- `docs/design.md`

### 自动生成/自动更新

这些文件由 marker 管理，手动改动可能会在升级时被覆盖：

| 文件 | marker |
|---|---|
| `CLAUDE.md` | `<!-- HGF:BEGIN/END -->`、`<!-- CCGS:BEGIN/END -->` |
| `.gitignore` | `# >>> CCGS:BEGIN` / `# <<< CCGS:END` |
| `.claude/docs/technical-preferences.md` | `<!-- CCGS:TECHPREF:BEGIN/END -->` |
| `docs/framework-lock.json` | 整文件由工具写入 |

### 项目级配置

`project.yaml` 如果已经存在，`ccgs-sync` 不覆盖。它只在首次安装时生成最小 Web 配置。之后请用 `/project-settings` 或手工维护。

---

## 7. CCGS 子模块维护

完整的 GitHub 建仓、remote、SSH、private/public 决策见 `docs/workflows/github.md`。默认 private + SSH。

```bash
cd ccgs
git fetch upstream
git merge upstream/main
git push origin main

cd ..
git add ccgs
git commit -m "chore: update ccgs submodule"
git push
```

`ccgs` 的 remote：

- `origin`: `git@github.com:cdmstrong/Claude-Code-Game-Studios.git`
- `upstream`: `https://github.com/Donchitos/Claude-Code-Game-Studios.git`

---

## 8. HGF 发布前检查

```bash
npm test
npm run arch
npm run sync        # 检查模板框架漂移
```

完整发布：

```bash
npm run release --no-e2e
```

如果需要浏览器验收，先启动对应模板的 dev server，再跑：

```bash
npm run release
```

---

## 10. 已有项目首次安装 harness

已有普通 Web/HGF 项目（比如 `city-world`）想接入 factory + CCGS harness，但项目里还没有
`.claude/`、`docs/framework-lock.json` 时，走首次安装：

```bash
~/.claude/skills/h5-game-factory/scripts/hgf.sh ccgs-init <project>
```

`ccgs-init` 底层就是 `ccgs-sync`，首次安装和升级共用同一套逻辑：

- 创建 `.claude/`、`studio-tests/`；
- 生成或 marker 化 `CLAUDE.md`；
- 生成 `docs/framework-lock.json`；
- 保留 `AGENTS.md`、`src/`、`tests/`、`package.json`；
- 保留已有 `project.yaml`，不覆盖；
- 不创建或覆盖 `AGENTS.md`（新项目生成流程才会写 `AGENTS.md`）；
- 默认不注入 HGF runtime framework；需要时另跑 `hgf-sync`。

安装后必须检查：

```bash
~/.claude/skills/h5-game-factory/scripts/hgf.sh ccgs-check <project>
```

---

## 11. Skill 安装

`skills/h5-game-factory/` 是 skill 的唯一源。用户目录里的入口应当是软链接：

```bash
bash tools/install-skill.sh              # 安装/更新 ~/.claude/skills/h5-game-factory
bash tools/install-skill.sh --check      # 检查是否指向当前工厂
```

如果目标已经是真实目录，脚本会拒绝覆盖，避免吃掉用户本地修改。手工移走旧目录后再运行安装即可。

软链接建立后，工厂仓库升级 skill，不需要再复制一次；Claude Code 会从当前工厂源码读取 `/h5-game-factory`。

---

## 12. 中文输出

CCGS fork 已在 `CLAUDE.md` 中默认要求简体中文输出。HGF 接入时还会通过 `<!-- HGF:BEGIN/END -->` 写入项目级中文约定：

- 面向用户的输出使用简体中文；
- 命令名、路径、代码标识符、状态 token 保持原文。

这样中文要求是 harness 的一部分，不需要每个游戏项目手工改。
