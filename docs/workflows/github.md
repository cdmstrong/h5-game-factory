# GitHub 流程

本文是 HGF 工厂和游戏项目的 GitHub 使用规范。默认策略：

- **默认 private**：创建任何仓库时默认 `--private`；
- **默认 SSH**：remote 使用 `git@github.com:<owner>/<repo>.git`；
- **public 必须用户明确授权**：公开仓库是对外发布，不能在用户没有明确说明时创建；
- **不自动建仓**：`new-game` 只做本地 `git init` 和首次提交，不自动创建 GitHub 仓库。

---

## 1. 三类仓库

| 仓库 | 用途 | 当前仓库 |
|---|---|---|
| factory 仓库 | 管理 HGF 框架、模板、工具、skill、CCGS submodule | `git@github.com:cdmstrong/h5-game-factory.git` |
| CCGS fork | 管理 AI 开发 harness | `git@github.com:cdmstrong/Claude-Code-Game-Studios.git` |
| game 仓库 | 管理具体游戏源码 | 每个游戏独立仓库，按需创建 |

原则：

- 游戏项目不放进 factory 仓库；
- factory 升级不会自动改游戏项目；
- 游戏项目升级必须显式运行同步命令。

---

## 2. 首次安装工厂

```bash
git clone git@github.com:cdmstrong/h5-game-factory.git
cd h5-game-factory
git submodule update --init --recursive
bash tools/install-skill.sh
npm install
npm test
```

验证：

```bash
~/.claude/skills/h5-game-factory/scripts/hgf.sh factory
~/.claude/skills/h5-game-factory/scripts/hgf.sh ccgs-version
bash tools/install-skill.sh --check
```

如果 `ccgs-version` 报错，说明 submodule 没初始化，先跑：

```bash
git submodule update --init --recursive
```

---

## 3. 给新游戏创建 GitHub 仓库

`new-game` 默认只做本地 Git：

```bash
~/.claude/skills/h5-game-factory/scripts/hgf.sh new text_idle ../my-game "我的游戏" --ccgs
cd ../my-game
```

此时项目有本地 Git 历史和首次提交，但没有 GitHub remote。

创建 **private** 仓库并推送：

```bash
gh repo create cdmstrong/my-game --private --source=. --remote=origin --push
```

确认：

```bash
git remote -v
git branch --show-current
```

期望：

```text
origin  git@github.com:cdmstrong/my-game.git (fetch)
origin  git@github.com:cdmstrong/my-game.git (push)
```

如果 `gh` 创建出来的 remote 是 HTTPS，改成 SSH：

```bash
git remote set-url origin git@github.com:cdmstrong/my-game.git
```

---

## 4. Public 仓库

只有在用户明确说“public / 公开仓库 / 发布到公开 GitHub”时才能创建 public：

```bash
gh repo create cdmstrong/my-game --public --source=. --remote=origin --push
```

不要从“以后要发布”推断 public。公开仓库会被索引和缓存，属于对外发布动作。

---

## 5. 把已有本地项目接到 GitHub

如果项目已经有本地 Git，但没有 remote：

```bash
cd <project>
gh repo create cdmstrong/<repo-name> --private --source=. --remote=origin --push
```

如果 GitHub 仓库已经存在：

```bash
cd <project>
git remote add origin git@github.com:cdmstrong/<repo-name>.git
git push -u origin main
```

如果分支不是 `main`：

```bash
git branch -M main
git push -u origin main
```

---

## 6. 工厂仓库更新

```bash
cd h5-game-factory
git pull --ff-only
git submodule update --init --recursive
bash tools/install-skill.sh --check
npm test
```

如果 skill 源更新了，`~/.claude/skills/h5-game-factory` 是软链接，会自动指向最新内容，不需要复制。

---

## 7. CCGS submodule 更新

```bash
cd h5-game-factory/ccgs
git fetch upstream
git merge upstream/main
git push origin main

cd ..
git add ccgs
git commit -m "chore: update ccgs submodule"
git push
```

CCGS remote：

```text
origin    git@github.com:cdmstrong/Claude-Code-Game-Studios.git
upstream  https://github.com/Donchitos/Claude-Code-Game-Studios.git
```

如果只更新到 fork 的最新 commit，不改官方 upstream：

```bash
cd h5-game-factory
git submodule update --remote ccgs
git add ccgs
git commit -m "chore: update ccgs submodule"
git push
```

---

## 8. 版本 tag

HGF 框架 tag 命名：

```text
hgf-v0.1.0
```

含义：

- 标记 `framework/hgf` 的运行时框架版本；
- 同时包含当时工厂工具链、模板、skill 的配套状态；
- 游戏项目可以单独停留在旧版本，不自动升级。

打 tag 只在测试通过后做：

```bash
npm test
npm run arch
npm run sync

git tag -a hgf-vX.Y.Z -m "HGF framework vX.Y.Z"
git push origin hgf-vX.Y.Z
```

---

## 9. 发布 / 建仓决策

任何时候要创建 GitHub 仓库，先确认：

1. owner：默认 `cdmstrong`；
2. repo name：英文短横线；
3. visibility：默认 `private`；
4. remote：SSH；
5. 是否 push：默认 push，除非用户说只本地初始化。

不要在用户没有明确授权时：

- 创建 public 仓库；
- 修改已有 remote；
- force push；
- 把游戏项目嵌套进 factory 仓库。
