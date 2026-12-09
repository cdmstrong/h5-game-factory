---
name: asset-audit
description: "Audits game assets for compliance with naming conventions, file size budgets, format standards, and pipeline requirements. Identifies orphaned assets, missing references, and standard violations."
argument-hint: "[category|all]"
user-invocable: true
allowed-tools: Read, Glob, Grep
model: sonnet
# Read-only diagnostic skill — no specialist agent delegation needed
---

## Phase 1: Read Standards

Read the art bible or asset standards from the relevant design docs and the AGENTS.md naming conventions.

**HGF-Web**: the authoritative standards are the project's generated `AGENTS.md`
plus `rules/hgf-web/hgf-ui.md` — colours and sizes come from theme tokens, never
from an image; do not invent naming patterns the project does not declare.
Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §5, §9.

---

## Phase 2: Scan Asset Directories

Scan the target asset directory using Glob:

- `assets/art/**/*` for art assets
- `assets/audio/**/*` for audio assets
- `assets/vfx/**/*` for VFX assets
- `assets/shaders/**/*` for shaders
- `assets/data/**/*` for data files

**HGF-Web**: scan **both** trees and compare them.
- `assets/art/**` — where `/art-generate` lands generated pixels (the manifest's
  source paths).
- `public/assets/**` and `public/fonts/**` — what Vite actually serves. This is
  the tree that decides whether an asset is in the game; `public/` today holds
  only `favicon.svg` and `fonts/NotoSansSC-{Regular,Bold}.otf` in every template.
- `src/game/data/**` replaces `assets/data/**` for data files, and is read-only
  at runtime.
- There is no `assets/shaders/` convention in the templates; a shader would live
  with the Three scene.

---

## Phase 3: Run Compliance Checks

**Naming conventions:**
- Art: `[category]_[name]_[variant]_[size].[ext]`
- Audio: `[category]_[context]_[name]_[variant].[ext]`
- All files must be lowercase with underscores

**File standards:**
- Textures: Power-of-two dimensions, correct format (PNG for UI, compressed for 3D), within size budget
- Audio: Correct sample rate, format (OGG for SFX, OGG/MP3 for music), within duration limits
- Data: Valid JSON/YAML, schema-compliant

**Orphaned assets:** Search code for references to each asset file. Flag any with no references.

**Missing assets:** Search code for asset references and verify the files exist.

**HGF-Web**:
- **Not in the build (HGF-specific finding).** An asset listed in
  `design/assets/asset-manifest.md` or present under `assets/art/` but **absent
  from `public/assets/`** is not served by Vite and is not in the game. Report
  it under its own heading — it is neither "orphaned" (it has an owner) nor
  "missing" (the file exists).
- **Orphaned**: a file under `public/assets/` that no code path can reach — no
  `load.image` / `TextureLoader` / CSS `url()` / `<img>` reference. In the
  templates today, no image is loaded from code at all, so any raster under
  `public/assets/` without a reference is genuinely unreachable.
- **Missing**: a `load.image('key', 'assets/…')` / `TextureLoader` / CSS `url()`
  path that does not resolve under `public/`. Note that Phaser and Three both
  resolve asset paths relative to the served root, so the reference is the path
  **without** the `public/` prefix.
- **Size budget**: the target is a phone browser download. An image far larger
  than its on-screen size, or a font or asset added to the first screen, is a
  size violation even when no per-file budget is declared — cite
  `npx vite build` output for the total.
- **Fonts**: a glyph the game displays must come from a font packaged under
  `public/fonts/` (the browser has no system-font fallback). A new font
  referenced in CSS but not present there is a missing asset.
- **Audio**: the framework ships no audio service and the templates contain no
  audio files, so audio standards only apply to files the project actually
  added.

---

## Phase 4: Output Audit Report

```markdown
# Asset Audit Report -- [Category] -- [Date]

## Summary
- **Total assets scanned**: [N]
- **Naming violations**: [N]
- **Size violations**: [N]
- **Format violations**: [N]
- **Orphaned assets**: [N]
- **Missing assets**: [N]
- **Overall health**: [CLEAN / MINOR ISSUES / NEEDS ATTENTION]

## Naming Violations
| File | Expected Pattern | Issue |
|------|-----------------|-------|

## Size Violations
| File | Budget | Actual | Overage |
|------|--------|--------|---------|

## Format Violations
| File | Expected Format | Actual Format |
|------|----------------|---------------|

## Orphaned Assets (no code references found)
| File | Last Modified | Size | Recommendation |
|------|-------------|------|---------------|

## Missing Assets (referenced but not found)
| Reference Location | Expected Path |
|-------------------|---------------|

## Not In The Build (HGF-Web only: in manifest / assets/art but absent from public/)
| File | Manifest Path | Public Path Expected |
|------|---------------|----------------------|

## Recommendations
[Prioritized list of fixes]

## Verdict: [COMPLIANT / WARNINGS / NON-COMPLIANT]
```

This skill is read-only — it produces a report but does not write files.

---

## Phase 5: Next Steps

- Fix naming violations using the patterns defined in AGENTS.md.
- Delete confirmed orphaned assets after manual review.
- Run `/content-audit` to cross-check asset counts against GDD-specified requirements.
