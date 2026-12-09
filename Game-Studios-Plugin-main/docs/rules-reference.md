# Path-Specific Rules

Rules are seeded by `/game-studios-init` into `.claude/rules/` (single copy — Claude Code auto-enforces them via `globs` frontmatter; verified). Other hosts read them on demand from the plugin copy at `${CLAUDE_PLUGIN_ROOT}/rules/`. Rule files carry both `globs:` and `paths:` frontmatter keys:

| Rule File | Path Pattern | Enforces |
| ---- | ---- | ---- |
| `gameplay-code.md` | `src/gameplay/**` | Data-driven values, delta time, no UI references |
| `engine-code.md` | `src/core/**` | Zero allocs in hot paths, thread safety, API stability |
| `ai-code.md` | `src/ai/**` | Performance budgets, debuggability, data-driven params |
| `network-code.md` | `src/networking/**` | Server-authoritative, versioned messages, security |
| `ui-code.md` | `src/ui/**` | No game state ownership, localization-ready, accessibility |
| `design-docs.md` | `design/gdd/**` | Required 8 sections, formula format, edge cases |
| `narrative.md` | `design/narrative/**` | Lore consistency, character voice, canon levels |
| `data-files.md` | `assets/data/**` | JSON validity, naming conventions, schema rules |
| `test-standards.md` | `tests/**` | Test naming, coverage requirements, fixture patterns |
| `prototype-code.md` | `prototypes/**` | Relaxed standards, README required, hypothesis documented |
| `shader-code.md` | `assets/shaders/**` | Naming conventions, performance targets, cross-platform rules |

## HGF-Web rules (`rules/hgf-web/`)

Four more rule files ship alongside the eleven above and are copied into `.claude/rules/hgf-web/` by the same `copy_tree`. They apply only to HGF-Web (Vite + TypeScript + Phaser 4 / Three.js / React 19) projects; the generic rules above keep their own globs and are not rewritten for HGF.

| Rule File | Path Pattern | Enforces |
| ---- | ---- | ---- |
| `hgf-architecture.md` | `src/game/**`, `src/framework/hgf/**` | Gameplay rules only in `src/game/domain/`; UI changes state only via `runtime.dispatch(command)`; no new global singletons; `game-data.ts` read-only at runtime; never hand-edit `src/framework/hgf/` (change `engines/hgf-web/framework/hgf/` and run `hgf-sync.mjs`); save-field renames need a migration and a `VERSION` bump |
| `hgf-ui.md` | `src/ui/**`, `src/game/pages/**`, `src/game/scene/**` | Numbers only through `formatNumber()`; colours and sizes only from theme tokens; Container input via a separate Rectangle; Scene subclasses must not define `create`; `document.fonts.ready` only after `fonts.load()`; React singletons created outside React, cleanup calls `stopSession()` not `destroy()`; a single rAF (inside `ThreeHost`); read `runtime.getSnapshot()` each frame |
| `hgf-qa.md` | `src/**`, `scripts/**` | Every new page/panel adds a smoke assertion and a screenshot to `shots/`; `npx vitest run` + `node scripts/verify.cjs` + `npx vite build` must be green before a commit; `verify-save.cjs` when save logic changed |
| `hgf-monetization.md` | `src/**` | Ad rewards only through `RewardGate.claim()` (never `outcome === 'completed'`); in-app delivery only through `deliverOnce()` reading `resultCode` (0/8/9/10); rewards must be idempotent |

Engine context for these rules: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md`.
