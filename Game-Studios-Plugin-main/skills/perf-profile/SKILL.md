---
name: perf-profile
description: "Structured performance profiling workflow. Identifies bottlenecks, measures against budgets, and generates optimization recommendations with priority rankings."
argument-hint: "[system-name or 'full']"
user-invocable: true
agent: performance-analyst
allowed-tools: Read, Glob, Grep, Bash
model: sonnet
---

## Phase 1: Determine Scope

Read the argument:

- System name → focus profiling on that specific system
- `full` → run a comprehensive profile across all systems

---

## Phase 2: Load Performance Budgets

Check for existing performance targets in design docs or AGENTS.md:

- Target FPS (e.g., 60fps = 16.67ms frame budget)
- Memory budget (total and per-system)
- Load time targets
- Draw call budgets
- Network bandwidth limits (if multiplayer)

**HGF-Web**: there is no engine draw-call budget and no engine memory ceiling —
do not report "draw calls" or "LOD / occlusion" against a target that does not
exist. The real budgets are frame time on a mid-range phone browser and the size
of what the phone downloads. Read `.studio/technical-preferences.md`
(`Performance Budgets`) for whatever `/setup-engine` wrote; if it is
`[TO BE CONFIGURED]`, say so rather than inventing one. Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §10–§11.

## Phase 3: Analyze Codebase

**CPU Profiling Targets:**
- `_process()` / `Update()` / `Tick()` functions — list all and estimate cost
- Nested loops over large collections
- String operations in hot paths
- Allocation patterns in per-frame code
- Unoptimized search/sort over game entities
- Expensive physics queries (raycasts, overlaps) every frame

**Memory Profiling Targets:**
- Large data structures and their growth patterns
- Texture/asset memory footprint estimates
- Object pool vs instantiate/destroy patterns
- Leaked references (objects that should be freed but aren't)
- Cache sizes and eviction policies

**Rendering Targets (if applicable):**
- Draw call estimates
- Overdraw from overlapping transparent objects
- Shader complexity
- Unoptimized particle systems
- Missing LODs or occlusion culling

**I/O Targets:**
- Save/load performance
- Asset loading patterns (sync vs async)
- Network message frequency and size

**HGF-Web**: translate the lists above — do not skip them, map them.

| Generic target | HGF-Web equivalent |
|---|---|
| `_process()` / `Update()` / `Tick()` | the per-frame path: `runtime.tickFrame(delta)` in the Phaser scene's `update`, or the single `requestAnimationFrame` loop inside `ThreeHost` (`render-three/three-runtime.ts`) |
| Physics queries per frame | none — no physics backend; collision is hand-written in `domain/` or the Three scene, so profile its loops directly |
| Texture / asset memory | files under `public/assets/` and `public/fonts/` decoded by the browser; check for images far larger than their display size |
| Draw calls / LOD / occlusion | not applicable (no engine renderer budget). What exists: `InstancedMesh` batching in `src/game/scene/`; a scene that creates one mesh per entity is the real hotspot |
| Asset loading sync vs async | whether the first screen waits on assets that could load later; the bundle must not put tens of MB in front of first paint |
| Save/load performance | `toDict()` / `fromDict()` + the storage adapter, including offline settlement on boot (`settleOffline`) |

HGF-specific things to flag:
- **A second `requestAnimationFrame`** outside `ThreeHost` — a hard rule
  (`rules/hgf-web/hgf-ui.md`), and a real perf bug.
- **React state driving per-frame 3D** — read `runtime.getSnapshot()` each
  frame instead; state-driven animation is a frame late and re-renders.
- **Allocations per frame** in the scene (new vectors / arrays / closures inside
  the loop).
- **Bundle size**: run `npx vite build` and read the output. This is a measured
  number, not an estimate, and it is the one budget a phone enforces.

---

## Phase 4: Generate Profiling Report

```markdown
## Performance Profile: [System or Full]
Generated: [Date]

### Performance Budgets
| Metric | Budget | Estimated Current | Status |
|--------|--------|-------------------|--------|
| Frame time | [16.67ms] | [estimate] | [OK/WARNING/OVER] |
| Memory | [target] | [estimate] | [OK/WARNING/OVER] |
| Load time | [target] | [estimate] | [OK/WARNING/OVER] |
| Draw calls | [target] | [estimate] | [OK/WARNING/OVER] |

<!-- HGF-Web: replace the Draw calls row with Bundle size (measured from
     `npx vite build`) and Initial load (first screen). Mark frame time as
     "phone browser, not measured on device" unless a measurement exists. -->

### Hotspots Identified
| # | Location | Issue | Estimated Impact | Fix Effort |
|---|----------|-------|------------------|------------|

### Optimization Recommendations (Priority Order)
1. **[Title]** — [Description]
   - Location: [file:line]
   - Expected gain: [estimate]
   - Risk: [Low/Med/High]
   - Approach: [How to implement]

### Quick Wins (< 1 hour each)
- [Simple optimization 1]

### Requires Investigation
- [Area that needs actual runtime profiling to confirm impact]
```

Output the report with a summary: top 3 hotspots, estimated headroom vs budget, and recommended next action.

---

## Phase 5: Scope and Timeline Decision

Activate this phase only if any hotspot has Fix Effort rated M or L.

Present significant-effort items and ask the user to choose for each:

- **A) Implement the optimization** (proceed with fix now or schedule it)
- **B) Reduce feature scope** (run `/scope-check [feature]` to analyze trade-offs)
- **C) Accept the performance hit and defer to Polish phase** (log as known issue)
- **D) Escalate to technical-director for an architectural decision** (run `/architecture-decision`)

If multiple items are deferred to Polish (choice C), record them under `### Deferred to Polish`.

This skill is read-only — no files are written. Verdict: **COMPLETE** — performance profile generated.

---

## Phase 6: Next Steps

- If bottlenecks require architectural change: run `/architecture-decision`.
- If scope reduction is needed: run `/scope-check [feature]`.
- To schedule optimizations: run `/sprint-plan update`.

### Rules
- Never optimize without measuring first — gut feelings about performance are unreliable
- Recommendations must include estimated impact — "make it faster" is not actionable
- Profile on target hardware, not just development machines
- Static analysis (this skill) identifies candidates; runtime profiling confirms

**HGF-Web**:
- "Target hardware" is a mid-range phone browser. A desktop number says nothing
  about it; if no phone-class measurement exists, label the frame-time row
  **unmeasured** instead of filling it from the dev machine.
- There is no engine profiler to open. What can be measured: `npx vite build`
  output (size, chunk breakdown), a Playwright run at a phone viewport capturing
  frame timing and `page.screenshot()` evidence, and the dev server's own logs.
- "Estimated Current" is an estimate for everything except bundle size — say
  which rows are measured and which are inferred.
- Never recommend an engine feature HGF does not have (LODs, occlusion culling,
  a physics engine, a draw-call budget).
