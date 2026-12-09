---
name: game-feel-design
description: "Improves the tactile satisfaction (game feel) of an action game that runs correctly but feels flat. Six-step pass: baseline weak moments, expressive register, event-to-feedback vocabulary, render-only implementation that never corrupts mechanics, impact-per-effort application order, and in-play validation. Produces design/feel/feel-tuning.md. Use during Production or Polish; feeds /visual-design-review."
argument-hint: "[blank | <target-system>]"
user-invocable: true
allowed-tools: Read, Glob, Grep, Write, Edit, AskUserQuestion, Task
model: sonnet
---

# Game Feel Design

This skill improves an **already-working game's** response and readability.
It does not design mechanics — it makes the mechanics feel good. The
`game-feel-designer` agent authors the tuning decisions; this skill is the
procedure.

**Output:** `design/feel/feel-tuning.md` — register, weak moments, feedback
vocabulary, effect budgets, validation thresholds. For a one-file toy
prototype, a short source-header note is enough; documentation must stay
lighter than the implementation.

**Upstream:** `design/art/visual-direction.md` (palette, register) and UX specs
(feedback hooks). **Downstream:** `/visual-design-review` audits satisfaction;
implementation lands in stories via the gameplay programmer.

---

## Phase 1: Establish the Baseline

Inspect the current build's entities, collision bounds, render hierarchy,
feedback helpers, performance constraints, and visual direction. Read code
where the game exists (`src/`, or the prototype). **Name the weak moments
before choosing any technique** — "landing has no response", "hits feel like
nothing", "rewards appear silently".

If no build exists yet, this skill is premature: it tunes a working game.

---

## Phase 2: Choose the Expressive Register

Infer tone from title, objects, shapes, palette, and the existing visual
direction. Follow `visual-direction.md`'s register if it exists — do not
invent a competing one.

| Register | Prefer | Avoid |
|---|---|---|
| Character / playful | pronounced squash, eyes, lively overshoot, particles | effects that obscure small characters |
| Abstract / minimal | tilt, trails, light pulses, restrained particles | faces and cartoon deformation |
| Serious / tense | weighty impact, restrained deformation, short camera kick | bouncy or noisy feedback |

When uncertain, be restrained: motion and light generalize better than faces
and bounce. Get user approval of the register before mapping events.

---

## Phase 3: Map Events to a Feedback Vocabulary

For each important event across **players, enemies, movable/fixed hazards,
projectiles, and rewards**, choose a justified effect or explicitly `none`.
Keep distinct vocabularies — effects must not cross-read:

- **danger**: sharp silhouettes, alert flashes, sparks, short hard impacts;
- **reward**: glints, radial particles, softer pops, bright confirmation;
- **state change**: localized pulse, transition motif, controlled camera
  response;
- **near miss**: satisfying but visibly weaker than an actual reward — add
  one only when the trigger corresponds to a threat the player actually
  avoided; a proximity test that also fires when merely passing alongside
  teaches nothing and stays out;
- **cause of failure**: different failures look different — a rule-based
  loss (quota missed, counter filled) must not reuse the destruction effect,
  or it reads as being hit by nothing.

Record the vocabulary as a table in `feel-tuning.md`:

| Event | Category | Effect | Intensity (L/M/H) or `none` |
|-------|----------|--------|------------------------------|

**Do not exceed the vocabulary.** Use only role- and event-justified effects.

---

## Phase 4: Render-Only Implementation Rules

These are hard constraints the eventual story must obey:

- **Gameplay/collision stays authoritative.** Deformation, rotation, trails,
  flashes, and recoil go to render-only visuals. Before changing how
  something moves on screen, find which position collision and pickup read;
  if they read the drawn position, a motion change is a rule change — stop
  and surface it.
- Draw a hazard **at least as large as its active hit area** for as long as
  it can hit. An effect that grows from small while the hit area is already
  full-size destroys the player at a visible distance.
- Clamp every deformation and camera displacement, and return it to rest.
- Gate costly/disruptive effects by speed, charge, impact, or rarity.
- Preserve buffered input during hit stop; never move the authoritative
  player into danger only for visual recoil.
- Prefer small local presentation helpers over a large juice framework.
- Cap particles/trails on constrained targets; set a minimum acceptable
  frame rate.

**HGF-Web**: the render-only rule maps onto the framework's layering, and the
framework gives it a mechanical guarantee.
- **Where presentation code may live**: `src/ui/**`, `src/game/pages/**`,
  `src/game/scene/**`, `src/scenes/**`. **Where it may not**: `src/game/domain/**`
  (rules), `src/game/data/**` (read-only numbers), `src/framework/hgf/**`
  (never). A feel change that touches domain is a mechanic change — stop and
  surface it.
- **How the UI reads state**: only through `runtime.getSnapshot()` /
  `runtime.dispatch(command)`. Shake, flash, squash and trails are applied to
  the rendered objects, never to the state the rules read.
- **Time**: `GameRuntime` takes an injectable `now`, and time advances through
  `Clock.advance(deltaMs)` (fixed steps, 50 ms frame clamp) or
  `runtime.runSteps(n)`. Hit stop and slow-motion are presentation timing — keep
  them out of the domain clock, or a "purely visual" slow-mo becomes a rule
  change.
- **Constrained target**: the phone browser. Cap particle and trail counts
  against that, and remember Three has a single `requestAnimationFrame` inside
  `ThreeHost` — a per-effect rAF is a hard-rule violation, not a technique.
Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §4–§5, §7, §10.

---

## Phase 5: Apply in Impact-Per-Effort Order

Effects are applied only where supported, in this order — stop when the
register or budget says stop:

1. **event confirmation**: hit flash, short impact particles, landing
   response;
2. **impact weight**: hit stop or restrained camera kick;
3. **motion expression**: tilt, squash/stretch, easing and anticipation;
4. **world consistency**: relevant enemies, hazards, projectiles, and rewards
   each get an appropriate response;
5. **high-speed polish**: trails and afterimages;
6. **character expression** only when register and on-screen size support
   it.

Record which level was reached and why in `feel-tuning.md`.

---

## Phase 6: Validate in Play

Compare before/after at normal speed; inspect a rendered high-feedback frame.
All must hold:

- Controls remain immediate; buffered input is not dropped.
- Visual bounds do not misrepresent collision bounds.
- Where seeded/simulated players exist, their results are **identical**
  before and after a presentation-only pass — any difference means the pass
  reached the rules; find it before judging feel.
- Player, primary hazard, and reward remain readable during the busiest
  effect stack.
- The strongest feedback is reserved for the most important events.
- Effects return to rest without accumulation or leaks.
- Performance stays within budget.

If polish materially changes hazard readability or practical difficulty,
rerun only the reachable balance/mechanic checks — not a full telemetry
sweep by default.

**HGF-Web**: run this phase in a real browser, not by reading code.
- Start the dev server and drive the game with Playwright through the scripted
  seams (`window.__<GAME>__` probes, `window.__HW_TEST__` hooks, `data-testid`
  selectors); capture BEFORE / ACTION / AFTER `page.screenshot()` sequences for
  each effect, at the template viewport and at a phone viewport with touch.
- **"Identical before and after" is mechanically checkable here**: because the
  clock is injectable, run the same scripted inputs with
  `runtime.runSteps(n)` (or `page.clock`) before and after the pass and compare
  the probe values. If a presentation-only change moves a domain number, it
  reached the rules — find it before judging feel.
- **Never validate timing with `waitForTimeout`.** A feel judgement taken after
  a real-time wait is a judgement about the machine, not the game.
- "Performance stays within budget" means the phone-browser target: check frame
  timing at the phone viewport and the `npx vite build` size, not a desktop
  frame counter.
Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §6–§7, §10.

---

## Phase 7: Close

Write `design/feel/feel-tuning.md` (or the short note for a one-file toy),
update `production/session-state/active.md`, and hand off:

- implementation stories for the chosen effects (render-only rules quoted
  into the story);
- `/visual-design-review` — satisfaction checklist audits this work;
- `/game-visual-direction` — register and palette decisions live there;
  changes flow back through it, not around it.

---

## Guardrails

- **Never let presentation change gameplay state.** If a feel change alters
  collision, scoring, or AI behavior, it is a mechanic change — surface it
  and route it through the owning design skill.
- No effect without a justified event; no vocabulary bleed between danger,
  reward, state, and failure.
- Do not mandate a juice framework or a fixed technique list; the catalog is
  a menu, not a checklist.
- Fixed scenery without an active state needs no motion merely for
  liveliness; do not deform fixed walls or rooted spikes as though they
  landed — flash or particle response instead.
