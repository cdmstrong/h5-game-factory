# h5-game-factory

Vite + TypeScript + Phaser 4 + RexUI + Three.js + React 19 的 H5 游戏工厂。

**当前状态：四套模板齐备（五形态覆盖）。** `ui_flat` / `three_ui` / `text_idle` / `three_wave` 可跑、可测；形态 2（双 canvas）已过 Spike；233 渠道已落地。已生成游戏：`city-world`（市长养成日记）、`zombie-highway`（僵尸公路 → 已回流为 `three_wave` 模板）。

## 现在能做什么

```bash
# 形态 1：纯 2D（Phaser 4 + RexUI）
cd templates/ui_flat
npm install
npx vite --port 5193          # http://127.0.0.1:5193
node scripts/verify.cjs       # 6 项
node scripts/verify-save.cjs  # 5 项

# 形态 3：3D 场景 + 2D 界面（Three + React DOM）
cd templates/three_ui
npm install
npx vite --port 5194          # http://127.0.0.1:5194
node scripts/verify.cjs       # 13 项（含 3D 拾取）

# 形态 3/4：波次射击（Three + React DOM，含 BOSS/冰冻/击退）
cd templates/three_wave
npm install
npx vite --port 5199          # http://127.0.0.1:5199
node scripts/verify.cjs       # 70+ 项（战斗系统 + 元系统）

# 全部域层单测
cd ../.. && npx vitest run    # 113 个
```

## 工具链

```bash
pnpm new           # 新建游戏：pnpm new --template ui_flat --out ../my-shop --name "灵茶小铺"
pnpm sync          # 检查框架拷贝是否漂移（exit 1 = 有漂移）
pnpm sync:fix      # 刷进所有模板
pnpm release       # 同步 + 113 单测 + 浏览器验收（红了不许提交）
pnpm release:fast  # 跳过浏览器验收
pnpm arch          # 分层校验：依赖方向 + 引擎无关层
```

详见 `docs/08-Factory工具链.md`。

## 文档

| 文档 | 内容 |
|---|---|
| `docs/00-框架方案.md` | **主方案**：五种形态 → 三套渲染基座，分层、目录、模板、实施顺序 |
| `docs/03-RexUI兼容性.md` | RexUI 的 10 个使用陷阱（实测） |
| `docs/04-React与引擎宿主.md` | React 宿主契约、StrictMode、懒加载、字体检测 |
| `docs/05-前端基础库选型.md` | Tailwind / Motion / Zustand / shadcn 的取舍 |
| `docs/06-模板实测与踩坑.md` | Phase 1：Container 输入坑、存档闭环、体积 |
| `docs/07-three_ui模板.md` | Phase 2：StrictMode 解绑坑、Three 材质过曝、验收数据 |
| `docs/08-Factory工具链.md` | Phase 3：new-game / sync / release / 架构校验 |
| `docs/09-3D微缩城市场景风格.md` | **已验证风格规范**：低矮玩具城市 + solidify 描边 + 参考三灯配置；含可运行 Demo 与截图 |
| `docs/10-波次射击模板.md` | **three_wave 模板**：波次成长/小怪、BOSS 霸体与酸弹、击退冷却制、冰冻、9 个踩坑记录 |
| `docs/11-Babylon融合方案.md` | **Babylon 作为第三个渲染后端**：render-babylon 边界、两个 spike、工具链登记清单、lock 词汇 P0 |
| `docs/HARNESS.md` | HGF 运行时框架与 CCGS 开发 harness 的分工、版本锁定、submodule 维护 |
| `docs/workflows/github.md` | GitHub 流程：默认 private、SSH remote、建仓、工厂/游戏仓库更新 |
| `docs/workflows/i18n.md` | 多语言：中文原文即 key、locale 持久化、漏翻检查 |
| `docs/workflows/input-mapping.md` | 多端操作：手机端/电脑 Web 端输入映射与验收 |
| `AGENTS.md` | 常驻硬规则与流程索引，改代码前先看 |

## 结构

```text
framework/hgf/          框架唯一真相，引擎无关
  core/                 result · clock · number-format · save · i18n · text-guard
  app/                  game-state · game-store · game-runtime（TypedEmitter）
  platform/             storage · save-service · ads · iap
  platform/providers/   leyuan233（233 乐园渠道）
  render-three/         three-runtime · three-input · three-fallback
  render-babylon/       babylon-runtime · babylon-input · fallback · diagnostics · disposal
  render-phaser/        Phaser 基座占位（抽出时机：第二款 Phaser 游戏）
  ui-rex/               RexUI 适配层占位（只服务 render-phaser）
  ui-react/             three-host · hooks · runtime-store

templates/
  ui_flat/              形态 1：Phaser 4 + RexUI（GameShell + 3 页）
  three_ui/             形态 3：Three + React DOM（4 展台 + 面板）
  three_wave/           形态 3/4：Three + React DOM（波次射击完整玩法）
  text_idle/            形态 5：React DOM 零引擎（政策 + 日记）

city-world/             第一款用工厂生成的游戏（市长养成日记）

spikes/                 已通过的可行性验证工程（a/b/c + d2 Babylon 宿主，消费框架代码）
```

## 两种形态共用同一层

`core / app / platform` 被两个模板逐字共用——这是分层是否真的生效的唯一证据。

| | `ui_flat` | `three_ui` |
|---|---|---|
| 渲染 | Phaser 画布 | Three 画布 + DOM |
| UI | RexUI（canvas 内） | React DOM + Tailwind |
| 状态订阅 | `GameShell` 手动 refresh | Zustand `bindRuntime` |
| 业务代码 gzip | 8.6 KB | 127 KB（含 React + Motion + Zustand） |

## 测试与验收

| 项 | 结果 |
|---|---|
| Spike C（双 canvas） | 7 ✅ |
| framework 单测 | 69 ✅（含 12 个 233 渠道） |
| `text_idle` domain | 32 ✅ |
| `text_idle` 浏览器验收 | 8 ✅（零 canvas 断言） |
| `ui_flat` domain | 28 ✅ |
| `three_ui` domain | 28 ✅ |
| `ui_flat` 浏览器 smoke | 6 ✅ |
| `ui_flat` 存档闭环 | 5 ✅ |
| `three_ui` 浏览器验收 | 13 ✅（含 3D 拾取 / DOM 不穿透） |
| 分层校验 | ✅（故意违规会被抓，退出码正确） |
| 生成项目实测 | ✅ 两个 /tmp 项目独立跑通全部 smoke |

## 下一步

| 阶段 | 内容 |
|---|---|
| Phase 3 | ✅ Factory 自动化完成（见 `docs/08`） |
| Phase 4 | ✅ Spike C 通过 + 233 渠道适配；`mix_canvas` 模板与 TapTap 渠道待做 |

详见 `docs/00-框架方案.md` §11。
