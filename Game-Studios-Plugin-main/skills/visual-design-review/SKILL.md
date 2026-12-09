---
name: visual-design-review
description: "Traditional game-art quality gate: audits the game's visuals for clarity (what happened / where to go / where am I), satisfaction (immediate, felt, consistent feedback), style (art-bible coherence), visual hierarchy, VFX semantics, audio-visual coordination, and UI/UX layering — against real screenshots of a running build, not documents alone. Verdict APPROVE / CONCERNS / REJECT. Use in Pre-Production after /ux-review, and again in Polish after /art-generate."
argument-hint: "[<scope: pre-production | polish | <screen-or-system>]"
user-invocable: true
allowed-tools: Read, Glob, Grep, Write, Edit, Bash, AskUserQuestion, Task
model: sonnet
---

# Visual Design Review

This is the design-quality gate that traditional art departments run and
document-driven workflows skip: it checks the **player-facing result**, not
the paperwork. The `visual-design-reviewer` agent issues the verdict; this
skill is the procedure.

**Inputs:** `design/art/art-bible.md`, `design/art/visual-direction.md`,
`design/ux/*.md`, `design/feel/feel-tuning.md` (if present),
`design/assets/asset-manifest.md`, and — mandatory in `polish` scope — real
screenshots/screen captures of the running game.

**Output:** `design/art/visual-design-review-[date].md` with per-section
PASS / CONCERNS / FAIL and a final verdict token.

**Home in the studio workflow:** Pre-Production (after `/ux-review`, before
`/create-epics`) with mockups/wireframes/still-frame validations; Polish
(after `/art-generate`, before release gate) against actual screenshots.
Re-runnable per screen or system.

---

## Phase 0: Scope and Evidence

- Determine scope: **pre-production** (documents + wireframes + concept
  stills), **polish** (running build screenshots required), or a named
  screen/system.
- In polish scope: **no screenshots = incomplete review**. Run the build,
  capture at least: title/menu, core gameplay at its busiest moment, a
  failure moment, a success/reward moment, HUD-heavy state. If the game
  cannot run, say so and stop — do not review from imagination.
- Read the upstream documents listed above. Missing art bible or visual
  direction: note as a CONCERNS-level gap, review what exists, and point at
  the authoring skill.

**HGF-Web**: in polish scope the screenshots come from a real browser, not an
engine window — start the dev server (`npx vite --port <模板端口> --strictPort &`)
and capture with Playwright (`page.screenshot()`; `scripts/verify.cjs` already
writes `shots/*.png`). Capture each required moment as a BEFORE / ACTION / AFTER
sequence at the template's design resolution, plus one **phone viewport with
touch** (`hasTouch: true`, `deviceScaleFactor: 2`) for anything input- or
layout-related. Decouple game time with `page.clock` or `runtime.runSteps(n)`
before capturing a timing-sensitive moment — a screenshot taken after a
`waitForTimeout` shows whatever the machine happened to reach.
Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §6–§7, §10.

---

## Phase 1: The Checklist (8 sections)

Work through each section. For every item: PASS / CONCERNS / FAIL + one-line
evidence pointing at the specific screenshot or document line.

### 1. Clarity
- Player can tell **what is happening** in the scene (events read without
  text).
- Player can tell **where to go** (wayfinding via color/value/motion, not
  markers alone).
- Player can tell **where they are** (environment identity, position cues).

### 2. Satisfaction
- Every input gets an **immediate** response (no silent buttons, no dead
  hits).
- Success feels good; failure feels distinct — and failures with different
  causes read differently.
- Feedback is consistent across visual / audio / haptic channels (verify
  against UX specs' interaction maps and feel-tuning vocabulary).

### 3. Style
- Art bible rules (shape language, palettes, prohibitions) are actually
  visible in the screenshots — not just documented.
- No element from the style-prohibition list appears.
- Consistency beats brilliance: no beautiful-but-off-world element.

**HGF-Web**: the project's style rules are enforceable in code — colours and
sizes come only from theme tokens (`theme/tokens.ts`, or the Tailwind `@theme`
block in `src/index.css`) and numbers only from `formatNumber()`. A hard-coded
hex value or font size in `src/ui/**`, `src/game/pages/**` or
`src/game/scene/**` is a Style FAIL regardless of how it looks, and it names the
file to fix. Also check that any art the manifest lists is actually present
under `public/assets/` — art that exists only in `assets/art/` is not on screen.
Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §5, §9.

### 4. Visual Hierarchy
- The most important information is the most visually dominant (size,
  contrast, position, motion).
- Strong/weak contrast, shape/size contrast, and detail distribution are
  layered deliberately (protagonist > threat > reward > backdrop).
- Center stays readable; noise lives on the periphery.

### 5. Concept / Environment
- Concept stills serve the core loop, not vanity shots.
- Environment has a defined focal area per scene (what is this place's
  point?).
- Biome/area identity is distinguishable within seconds.

### 6. VFX Semantics
- Every effect answers "what type and who cast it" from shape family and
  color role alone.
- Distinct semantics verified: blocking vs healing vs buff vs debuff vs
  environmental.
- VFX style matches the rendering style (no style-contract breaks).

### 7. Audio-Visual Coordination
- Where `audio-director`/`sound-designer` docs exist: audio events align
  with visual feedback moments (same timing, same intensity tiers).
- Frequency/ADSR/distance-attenuation choices are audio's domain — here we
  only check that visual and audio agree on **when** and **how strongly**,
  not redesign sound.

**HGF-Web**: the framework ships no audio service and the templates contain no
audio files, so "audio events align with visual feedback" is N/A until the
project adds audio — say N/A with that reason, do not mark it PASS. If audio
exists, check the project keeps **one** player only (Phaser Audio for the Phaser
form; a WebAudio wrapper for the React forms — never both at once).

### 8. UI / UX Layering
- UX decisions (interaction, information architecture) lead; UI styling
  follows — verify UI did not override UX intent.
- Every interactive component's states (default/hover/active/disabled/
  loading/empty/error) are visually distinct.
- Motion/animation in UI matches the game's register and pacing.

**HGF-Web**: the primary input is touch, so the "hover" state does not exist on
the target surface — a component whose only affordance is hover, or whose hit
area is smaller than a fingertip, is a FAIL. Phaser buttons must use a separate
`Rectangle` for input rather than a hit area computed on a `Container` (the
known trap: the button looks tappable and does nothing) — verify by tapping at
the phone viewport, not by reading code. Also check the "UI shows a number"
cases: every displayed number must come from `formatNumber()`, and every colour
and size from theme tokens.

---

## Phase 2: Silhouette and Readability Tests

Where the game runs (polish scope):
- Capture the busiest gameplay frame; convert to solid black silhouettes;
  confirm protagonist / primary threat / primary reward distinguish.
- First-time-player 2-second check: from a fresh screenshot, can every
  object's role be identified in 2 seconds?
- Colorblind spot check: hue-only role assignments fail; hue must pair with
  value, shape, or position.

**HGF-Web**: "the busiest gameplay frame" must be produced deterministically —
drive the game to that state with scripted input (`window.__HW_TEST__` hooks in
`three_wave`, `data-testid` selectors, probe values) and capture it, rather than
hoping a real-time run passes through it. In a React form, a screenshot is the
only evidence of what the player sees: a `page.screenshot()` of the DOM, not a
reading of component state.

---

## Phase 3: Verdict

Rules:
- Any FAIL → verdict at most **CONCERNS** for that section; two or more
  FAILs, or a FAIL in Clarity or Satisfaction → **REJECT**.
- Missing screenshots in polish scope → not a verdict, a blocked review
  (state it).
- Verdict format (first line, machine-readable):

```
VISUAL-DESIGN-REVIEW: APPROVE
```
or
```
VISUAL-DESIGN-REVIEW: CONCERNS
```
or
```
VISUAL-DESIGN-REVIEW: REJECT
```

Below the token: the per-section table, evidence links, and the concrete
fixes (each fix names the owning skill or agent).

---

## Phase 4: Write the Report

Write `design/art/visual-design-review-[date].md`:

```markdown
# Visual Design Review — [date]

> Scope: [pre-production | polish | <target>]
> Evidence: [screenshot paths / document refs]
> Verdict: [token]

| # | Section | Verdict | Evidence |
|---|---------|---------|----------|
| 1 | Clarity | PASS/CONCERNS/FAIL | [ref] |
| 2 | Satisfaction | ... | ... |
| 3 | Style | ... | ... |
| 4 | Visual Hierarchy | ... | ... |
| 5 | Concept / Environment | ... | ... |
| 6 | VFX Semantics | ... | ... |
| 7 | Audio-Visual Coordination | ... | ... |
| 8 | UI / UX Layering | ... | ... |

## Fixes Required
- [issue] → route: [/skill or agent] — [what to change]

## Strengths Worth Keeping
- [what already works; keep it in the next iteration]
```

Update `production/session-state/active.md`; surface the verdict in
conversation with the report path.

---

## Guardrails

- **No screenshots, no polish verdict.** Document-only review is acceptable
  in pre-production scope only, and the report must say so.
- Review, don't redesign: findings name the fix and the owner; the review
  does not rewrite specs or code.
- Read-only with respect to upstream artifacts (art bible, visual direction,
  UX specs); the report is the only file written (plus session state).
- Audio specifics (frequency, ADSR, attenuation) belong to audio roles —
  flag misalignment, do not author audio decisions here.
- Surface agent disagreements rather than silently picking one (per studio
  protocol); if reviewer agents split, the verdict is the **worst** defensible
  section verdict.
