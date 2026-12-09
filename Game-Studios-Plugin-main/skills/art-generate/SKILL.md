---
name: art-generate
description: "The single art-generation entry point: turn approved asset specs (design/assets/specs/*.md) into real image assets through cloud APIs (generate2dmedia route_media.py / gpt-image-2 API) or a host-native cloud image tool, never local ComfyUI. Picks the route per asset, writes files to assets/art/**, and updates asset-manifest.md. Use when specs are approved and it's time to actually generate art. This plugin bundles no image model or API key — it routes to capabilities already present in the user's environment."
argument-hint: "[all | <spec-file-or-slug>] [--dry-run]"
user-invocable: true
allowed-tools: Read, Glob, Grep, Bash, Write, Edit, AskUserQuestion, Task
model: sonnet
---

# Art Generate

This skill is the **single art-generation entry point**, not an image model.
It consumes approved specs from `/asset-spec` and generates pixels through
**cloud routes only**: the `generate2dmedia` API router (`route_media.py`),
the `gpt-image-2` API path, or a host-native cloud image tool. **Local ComfyUI
is not part of this workflow** — do not start a local server or install models.
If no cloud route is configured, it falls back to emitting ready-to-paste
prompts and reports that no images were produced.

**Output:** images under `assets/art/**` (or prompts under
`design/assets/prompts/` when no route is available), plus updated
`design/assets/asset-manifest.md`.

**Home in the studio workflow:** specs come from `/asset-spec` (Pre-Production);
this skill is the Production step that turns approved specs into pixels. The
autonomous `/auto-game-in-sleep` run also calls this skill for its
`ART_METHOD=generate` mode. `/asset-audit art` verifies the result.

---

## Phase 1: Read Approved Specs

1. Glob `design/assets/specs/*.md`. If none exist: "No asset specs found. Run
   `/asset-spec` first, then approve the specs before generating." Then stop.
2. If an argument was given (`<spec-file-or-slug>`), select only that spec.
   Otherwise select all specs whose assets are marked `Needed` in
   `design/assets/asset-manifest.md`.
3. From each spec, extract for every asset: Asset ID, name, category,
   Generation Prompt, dimensions/format, naming convention, and art-bible
   rules referenced. **Only use approved specs** — if a spec file has a
   `Status: Draft` header, warn and skip it.

Present the batch: "Found [N] assets to generate across [M] specs:
[category breakdown]. Proceed?" Wait for approval before generating.

---

## Phase 2: Detect Available Cloud Routes

Do **not** assume any route exists. Check in this order and record what is
found; never hardcode an absolute user path or start a local image server.
Never install models, never use a local ComfyUI install, and never treat a
local CLI as a cloud API call.

**Route A — `generate2dmedia` API router (primary).** If `generate2dmedia` is
installed in the host (`$HOME/.claude/skills/generate2dmedia/`), run its
capability check once per session:

```
python "<skill-dir>/scripts/forge_doctor.py" --host-tools none --save <scratch>/doctor.json
```

Read the `ROUTES` block — it reports which cloud API keys are configured
(OpenAI / Gemini / xAI / BytePlus ModelArk / fal.ai; keys are never printed)
and the resolved provider order. To preview without spending, run:

```
python "<skill-dir>/scripts/route_media.py" resolve --kind image
python "<skill-dir>/scripts/route_media.py" image --prompt-file <prompt.txt> --size <WxH> --out-dir <new> --dry-run
```

A configured key is the owner's consent — no per-call question. If all
providers are unconfigured, this route is unavailable. Route C applies.

**Route B — `gpt-image-2` API mode.** If `gpt-image-2` is installed, run its
`scripts/check-mode.js --json`. Only **mode A** (Garden API with
`ENABLE_GARDEN_IMAGEGEN` + `OPENAI_API_KEY`) counts as a cloud route here.
Mode B (host-native image tool) is allowed only when the tool itself is a
cloud service; mode C is advisor-only and falls back to prompts. Do not use
gpt-image-2's local scripts without a cloud API key.

**Route C — host-native cloud image tool.** If the host agent exposes an image
generation tool backed by a cloud service, use it with the spec's Generation
Prompt. A local on-device image tool does not qualify.

**Route D — no cloud route.** If no cloud route is configured, do not fake
success. Write each Generation Prompt verbatim to
`design/assets/prompts/<asset-id>-<slug>.md` and tell the user: "No cloud image
generation route is available. Prompts are ready at [path] — configure a cloud
API key or use a cloud image tool, then place outputs in `assets/art/` and
re-run `/art-generate` to update the manifest."

Report the detected routes before proceeding: "Cloud routes: [list]. [N]
assets will use [route], [M] will fall back to prompts." If `--dry-run`, stop
here and print the plan without generating.

---

## Phase 3: Generate Per Asset

For each approved asset, in order:

1. **Extract spec fields — never pass the whole Markdown spec to the model.**
   From the `## ASSET-[NNN]` block, pull apart:
   - **Prompt body** — only the text under `**Generation Prompt:**`, up to the
     next section. Keep style keywords, composition, color/lighting anchors and
     negative prompts; drop the metadata table, `Art Bible Anchors`, `Status`
     and all other headings.
   - **Dimensions / format / naming** — from the spec's `Dimensions`, `Format`
     and `Naming` fields. These become command arguments and post-processing,
     not extra prompt text.
   - **References** — any source/master image the spec names, in the exact
     order the prompt refers to them (`--reference` is order-sensitive).
   If the Generation Prompt section is empty, do not invent one from the
   Visual Description: mark the asset `Needs prompt` and skip it.
2. **Write a clean prompt file.** Save the extracted prompt body verbatim to a
   UTF-8 file (e.g. `design/assets/prompts/<asset-id>-<slug>.txt`, one file per
   asset/action). Do not put dimensions, provider instructions, file paths,
   metadata or API keys in it. For a reference edit, the prompt should say
   which reference number is which; `--reference` then supplies the images in
   that order.
3. **Pick the cloud route:**
   - 2D stills (characters, props, maps, UI, FX, concept art) → Route A
     `route_media.py image --prompt-file <prompt.txt> --size <WxH>`
     (`--reference` as extracted above). Route B/C only when Route A is
     unavailable.
   - character animation (image-to-video) → Route A
     `route_media.py video --prompt-file <prompt.txt> --reference <master.png>
     --duration <n>` (requires an approved master still; skip and warn if none
     exists)
   - 3D models → not supported by the cloud art bridge; record the asset as
     blocked and tell the user to model it externally. Local image-to-3D is
     explicitly out of scope.
   - no route → Route D prompt file
4. **Invoke the route** and record the returned JSON line: `route`, `model`,
   `artifact`, `sha256`, `estimateUsd`. Report the actual provider that ran —
   never say "generated" when the command failed or printed `no-route`.
5. **Land the file** in `assets/art/<category>/` using the spec's `Naming`
   convention (lowercase, underscores). Convert/export to the exact format and
   dimensions the spec requires; if the model returns a different size, resize
   to spec before verification, never silently ship the model's default.
6. **Verify** the file exists, has non-zero size, and matches the declared
   dimensions/format. Failed verification = asset stays `Needed`, report it.
7. **HGF-Web only — place the asset in the build.** A generated file under
   `assets/art/` is not in the game until it is copied into the project's
   `public/assets/` (or the template's `public/`), because Vite serves only
   `public/`. Copy after verification, keep the file name, and record **both**
   paths in the manifest (source `assets/art/...`, served `public/assets/...`).
   The domain layer never imports raw image files, and nothing under
   `src/game/domain/` or `src/framework/hgf/` is touched.
   Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §9.

The pure prompt files are model-neutral and reusable across providers: a spec
approved once can be generated with OpenAI now and Gemini or fal.ai later
without rewriting the prompt. Do not batch-generate blindly: generate one
master still per character first, get user approval, then derive sheets /
animations from it. For non-character assets, batching is fine.

---

## Phase 4: Update Manifest and Report

For each successfully generated asset, update `design/assets/asset-manifest.md`:
set Status to `Generated`, add the output path and generation date. Keep
`Needed` for failures and Route D fallbacks.

Write `/art-generate` report to `design/assets/generation-report-[date].md`:

```markdown
# Art Generation Report — [date]

| Asset ID | Name | Route | Model | Prompt File | Output Path | sha256 | Est. USD | Status |
|----------|------|-------|-------|-------------|-------------|--------|----------|--------|
| ASSET-001 | ... | api:openai | gpt-image-2.5-sunburst | design/assets/prompts/asset-001.txt | assets/art/char/... | abc... | 0.04 | Generated |
| ASSET-002 | ... | none (prompt only) | — | design/assets/prompts/asset-002.txt | — | — | — | Needs manual generation |

<!-- HGF-Web: add a "Served Path" column (`public/assets/...`) and a
     "Placed in build: yes / no" column. An asset with Status Generated but
     Placed = no is not in the game yet. -->

**Summary:** [N] generated, [M] prompt-only, [K] failed.
**Routes used:** [list]
**Prompt source:** `design/assets/specs/*.md` — Generation Prompt body only; spec metadata was not sent to the model.
```

---

## Phase 5: Next Steps

- Run `/asset-audit art` to verify naming, dimensions, and format compliance.
- If assets need character animation, run `/art-generate <character>` again
  after approving the master stills — it will use the cloud video route.
- **For HGF-Web projects**: generated art goes into `public/` (or the template's
  asset dir) only after copying from `assets/art/` — the domain layer never
  imports raw image files. The copy is step 7 of Phase 3, not a follow-up: an
  asset left only under `assets/art/` is not in the game. A new font follows the
  same rule and must be packaged under `public/fonts/` (the browser has no
  system-font fallback). Then run `/asset-audit art`, which checks the
  `public/` tree against the manifest.
  Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §9.
- This is the **only** production-stage art bridge for the interactive
  workflow: `/asset-spec` writes specs and prompts, `/art-generate` turns
  approved specs into pixels, then `/asset-audit` verifies them. The
  autonomous pipeline (`/auto-game-in-sleep`) has its own `ART_METHOD=svg`
  vector path; if it runs with `ART_METHOD=generate`, route it through this
  skill instead of inventing a fourth art path.

---

## Guardrails

- **Never claim an image was generated if no file landed on disk.** Route D
  is an honest fallback, not a failure to hide.
- **Never invent an API key, download a generation model, or start a local
  ComfyUI server.** If no cloud route is configured, say so.
- **Do not modify `design/assets/specs/*.md`** — specs are approved inputs.
- **Do not put generated art in `src/game/domain/`** — keep art in asset dirs
  and reference it from presentation code only.
- Bridge only: this skill must not copy or re-implement generation skills.
  If a cloud generation skill is missing from the host, tell the user how to
  install and configure it; do not vendor it into the plugin.
