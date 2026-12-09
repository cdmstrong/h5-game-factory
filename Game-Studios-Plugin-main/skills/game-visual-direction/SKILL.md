---
name: game-visual-direction
description: "Author the game's visual direction: how visuals communicate play state rather than decorate it. Blends AlterLab Game Art Director methodology (reference boards, shape language, silhouette readability, color meaning) with readable-gameplay direction (one protagonist/one danger/one reward, palette roles, text-free feedback, center readability). Produces design/art/visual-direction.md. Use after /art-bible, before /asset-spec and /ux-design. The art bible answers what the game looks like; this answers how the visuals speak."
argument-hint: "[blank | retrofit <file>]"
user-invocable: true
allowed-tools: Read, Glob, Grep, Write, Edit, AskUserQuestion, Task
model: sonnet
---

# Game Visual Direction

This skill authors **visual direction** — the layer between the art bible
(identity: what the game looks like) and asset/UX work (production). Its one
question: **does the visual layer communicate play state, or merely decorate
it?**

**Output:** `design/art/visual-direction.md`. **Downstream consumers:** the
`/asset-spec` Generation Prompts inherit palette roles and shape semantics;
`/ux-design` reads the hierarchy and feedback tables; `/game-feel-design`
reuses the register and palette decisions; `/visual-design-review` audits
against it.

**Home in the studio workflow:** Pre-Production, after `/art-bible`, before
`/asset-spec` and `/ux-design`. The art-director agent authors it; this skill
is the procedure.

---

## Phase 0: Parse Arguments and Context Check

- **Retrofit mode** (`retrofit design/art/visual-direction.md`): audit and
  repair an existing file in place — do not restart generation. Fix only the
  sections that fail the §6 checklist.
- **Fresh run** (no argument): continue below.
- Required context: `design/gdd/game-concept.md` and
  `design/art/art-bible.md`. If the art bible is missing, stop: "Visual
  direction builds on the art bible. Run `/art-bible` first." If the game
  concept is missing, stop and point at `/brainstorm`.
- Optional reads: `design/gdd/systems-index.md`, any GDDs with Visual/Audio
  Requirements, `design/ux/interaction-patterns.md` if it exists.

---

## Phase 1: Extract the Raw Material

From the concept and art bible, extract in parallel:

1. **Mood, material, geometry, motion** — the four seeds of the visual phrase.
2. **Shape language** (art bible §3): which geometric families already carry
   meaning.
3. **Color system** (art bible §4): existing hex values and variance ranges.
4. **Core mechanics**: from the systems index / GDDs, list the verbs the
   player performs (move, shoot, build, match, dodge).
5. **Named visual categories** from the art bible.

If visual tags are absent, derive and label 2–3 **concept-derived tags** from
the material, geometry, motion, or atmosphere — and say so in the document.

---

## Phase 2: The Three Unities (before any detail)

Establish, and get explicit user approval of, these three before designing
anything else:

1. **One protagonist** — the single visual element the eye lands on first.
2. **One primary danger** — the threat that must read instantly.
3. **One primary reward** — the payoff that must be unmistakable.

Present each with its silhouette rationale: "The protagonist reads because
[curved silhouette against angular threats, value contrast, motion quality]."
If any of the three cannot be named, the design is not ready — return to the
concept.

---

## Phase 3: Palette with Gameplay Roles

Choose a 3–5 color palette. **Every color gets a gameplay role.** Typical
roles: Player, Threat, Background, Positive feedback, Warning — adapt to the
game's actual mechanics (a state-switching game may need State-A / State-B
roles instead).

Map onto the art bible's color system where it exists (home / threat /
sacred / liminal palettes). Each entry:

| Role | Color | Hex | Usage rule | Variance |
|------|-------|-----|------------|----------|

**Iron rules:**
- A color with no gameplay role is decoration — cut it or give it a role.
- Warm/cool temperature shifts, value contrast, and saturation gradients do
  the wayfinding, not HUD markers. The player should feel drawn toward the
  objective without being told.
- Colorblind safety: roles must not rely on hue alone — pair hue with
  value, shape, or position.

---

## Phase 4: Mechanics-to-Visual Mapping

For each core mechanic and each significant game event, define the visual
state change or feedback effect, using the art bible's shape/color/lighting
language:

| Event | Non-UI visual response | Intensity (L/M/H) |
|-------|-----------------------|--------------------|
| Score / reward gain | ... | ... |
| Damage taken | ... | ... |
| Near miss | ... | ... |
| State change | ... | ... |
| Failure (rule-based) | ... | ... |
| Failure (destroyed) | ... | ... |

**Feedback must be legible without UI text.** Motion, shape, impact, timing,
contrast, and sound hooks carry the meaning. Failures with different causes
look different: a rule-based loss (quota missed) must not reuse the
destruction effect, or it reads as being hit by nothing.

**VFX semantics:** every effect answers "what type is this and who cast it?"
— blocking vs healing vs buff vs debuff, distinguishable by shape family and
color role alone.

---

## Phase 5: Composition and Readability

- **Keep the center readable.** Noisy texture and secondary motion go to the
  periphery unless a mechanic demands otherwise.
- **Silhouette test**: protagonist, danger, and reward must read as solid
  black shapes at gameplay camera distance, in one still frame, with no HUD
  text. If two read identically, one is redesigned — this is the
  2-second-recognition check for first-time players.
- **Transform familiar template symbols** through the game's own visual
  logic; cap adopted familiar elements at 2 and name the replaced unique
  element.
- **Detail distribution**: detail density follows importance — the
  protagonist carries the most detail, background the least.

---

## Phase 6: Write the Document

After user approval of phases 2–5 (present each phase, capture decisions with
`AskUserQuestion`), write `design/art/visual-direction.md`:

```markdown
# Visual Direction — [Game Title]

> Source: design/gdd/game-concept.md · design/art/art-bible.md
> Generated: [date] · Status: [Draft/Approved]

## 1. Visual Phrase
[One phrase unifying mood, material, geometry, motion — e.g. "pulsing neon organisms"]

## 2. Visual Tags
[#tag1, #tag2] (concept-derived if no tags were provided — say so)

## 3. The Three Unities
- Protagonist: [element + why it reads]
- Primary danger: [element + why it reads]
- Primary reward: [element + why it reads]
- 2-second recognition check: [pass/fail per element]

## 4. Palette Roles
| Role | Color | Hex | Usage rule | Variance |
|------|-------|-----|------------|----------|
[3–5 rows; every color carries a gameplay role]

## 5. Shape & Value
[Shape semantics inherited from art bible §3; value structure (high-key / low-key / full-range)]

## 6. Mechanics-to-Visual Map
| Event | Non-UI visual response | Intensity |
|-------|-----------------------|-----------|
[core events incl. distinct failure causes]

## 7. Composition & Readability Rules
- Center readability rule: [ ]
- Periphery budget: [ ]
- Familiar elements adopted (max 2): [ ]
- Replaced unique element: [ ]

## 8. VFX Language
[Effect semantics: type + caster distinguishable by shape family and color role alone; style must match the rendering style]

## 9. Asset Handoff
- Remains procedural: [ ]
- Becomes assets: [ ]
- Palette constraints for /asset-spec: [ ]
- Readability acceptance criteria: [ ]

## 10. AI-Generated Look Suppression
- Anti-generic measures: [tags as seeds; template symbols transformed]
- Silhouette-first review gate for all generated art
```

**HGF-Web**: anything listed under "Becomes assets" only reaches the game once it is copied into the project's `public/assets/` (from `assets/art/`), any font must be bundled because a browser has no system-font fallback, and audio stays a description — the framework has no audio service, only the rule that one player runs at a time. Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §9, §10.

Then update `production/session-state/active.md`.

---

## Phase 7: Close

Present next steps:
- `/asset-spec` — Generation Prompts inherit palette roles and shape semantics
- `/ux-design` — screens align with hierarchy and feedback tables here
- `/game-feel-design` — reuses this register and palette
- `/visual-design-review` — audits against this document
- `/gate-check pre-production` — artifact: `design/art/visual-direction.md`

---

## Guardrails

- **Do not duplicate the art bible.** Identity (style, shape language, color
  system, asset standards) lives in the art bible. This document is the
  expression layer built on it; reference art bible sections, never restate
  them.
- The style guide is law until amended — a new ruling updates the document,
  it does not silently bend it.
- **Every palette color has a gameplay role; every VFX has a semantic.**
- Do not put runtime-readable data or engine code in this document — visual
  direction only. Implementation belongs to stories and the technical artist.
- Validate before writing: protagonist, danger, and reward must pass the
  no-HUD-text still-frame test first.
