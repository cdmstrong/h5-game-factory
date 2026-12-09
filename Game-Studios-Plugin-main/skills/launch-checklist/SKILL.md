---
name: launch-checklist
description: "Complete launch readiness validation covering every department: code, content, store, marketing, community, infrastructure, legal, and go/no-go sign-offs."
argument-hint: "[launch-date or 'dry-run']"
user-invocable: true
allowed-tools: Read, Glob, Grep, Write
model: sonnet
---

> **Explicit invocation only**: This skill should only run when the user explicitly requests it with `/launch-checklist`. Do not auto-invoke based on context matching.

## Phase 1: Parse Arguments

Read the argument for the launch date or `dry-run` mode. Dry-run mode generates the checklist without creating sign-off entries or writing files.

---

## Phase 2: Gather Project Context

- Read `AGENTS.md` for tech stack, target platforms, and team structure
- Read the latest milestone in `production/milestones/`
- Read any existing release checklist in `production/releases/`
- Read the content calendar in `design/live-ops/content-calendar.md` if it exists

**HGF-Web**: the release candidate is the static `dist/` from `npx vite build` — there is no engine binary, no platform SDK, no cert submission, and no engine version to bump; the platform section below collapses to "a phone browser". Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §1, §6, §10. When the project is HGF-Web, replace the items marked *(not HGF)* with the HGF equivalents given at each section.

---

## Phase 3: Scan Codebase Health

- Count `TODO`, `FIXME`, `HACK` comments and their locations
- Check for any `console.log`, `print()`, or debug output left in production code
- Check for placeholder assets (search for `placeholder`, `temp_`, `WIP_`)
- Check for hardcoded test/dev values (localhost, test credentials, debug flags)

---

## Phase 4: Generate the Launch Checklist

```markdown
# Launch Checklist: [Game Title]
Target Launch: [Date or DRY RUN]
Generated: [Date]

---

## 1. Code Readiness

### Build Health
- [ ] Clean build on all target platforms
- [ ] Zero compiler warnings
- [ ] All unit tests passing
- [ ] All integration tests passing
- [ ] Performance benchmarks within targets
- [ ] No memory leaks (verified via extended soak test)
- [ ] Build size within platform limits
- [ ] Build version correctly set and tagged in source control

**HGF-Web**: "clean build" = `npx tsc --noEmit` clean + `npx vite build` exit 0; "unit tests" = domain vitest in the engine root (where the template has tests) and "integration tests" = `node scripts/verify.cjs` (plus `verify-save.cjs` for `ui_flat`) against a dev server; "build size within platform limits" = small enough for a phone to download. Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §6, §7.

### Code Quality
- [ ] TODO count: [N] (zero required for launch, or documented exceptions)
- [ ] FIXME count: [N] (zero required)
- [ ] HACK count: [N] (each must have documented justification)
- [ ] No debug output in production code
- [ ] No hardcoded dev/test values
- [ ] All feature flags set to production values
- [ ] Error handling covers all critical paths
- [ ] Crash reporting integrated and verified

### Security
- [ ] No exposed API keys or credentials in source
- [ ] Save data encrypted
- [ ] Network communication secured (TLS/DTLS)
- [ ] Anti-cheat measures active (if multiplayer)
- [ ] Input validation on all server endpoints (if multiplayer)
- [ ] Privacy policy compliance verified

**HGF-Web**: there is no server and no anti-cheat — the save is plaintext in `localStorage` (prefix `hgf:`) and the whole bundle is readable by the player, so "save data encrypted" and "anti-cheat" have no HGF implementation; the checks that do apply are that ad rewards go through `RewardGate.claim()` and purchases through `deliverOnce()` reading `resultCode`, and that no secret is in the shipped bundle. Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §5, §11; rule: `rules/hgf-web/hgf-monetization.md`. Record the unverifiable client-side state as accepted risk rather than as a passing check.

---

## 2. Content Readiness

### Assets
- [ ] All placeholder art replaced with final assets
- [ ] All placeholder audio replaced with final audio
- [ ] Audio mix finalized and approved by audio director
- [ ] All VFX polished and performance-verified
- [ ] No missing or broken asset references
- [ ] Asset naming conventions enforced

**HGF-Web**: "no missing or broken asset references" means every file the game shows exists under `public/` and is present in `dist/` after the build — art generated into `assets/art/` must be copied into `public/assets/` first, and the domain layer must not import images. Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §9.

### Text and Localization
- [ ] All player-facing text proofread
- [ ] No hardcoded strings (all externalized for localization)
- [ ] All supported languages translated and verified
- [ ] Text fits UI in all languages (text fitting pass complete)
- [ ] Font coverage verified for all supported languages
- [ ] Credits complete, accurate, and up to date

**HGF-Web**: "font coverage" is about fonts bundled under `public/fonts/` — a browser has no system-font fallback, so a language with no bundled font renders as missing-glyph boxes; "no hardcoded strings" means text goes through `t()` / `tFormat()` with entries in `src/game/i18n-dict.ts`, verified by the engine-root tools `i18n-lint.mjs` and `i18n-check.mjs`. Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §6, §9, §10.

### Game Content
- [ ] All levels/maps playable from start to finish
- [ ] Tutorial flow complete and tested with new players
- [ ] All achievements/trophies implemented and tested
- [ ] Save/load works correctly for all game states
- [ ] Difficulty settings balanced and tested
- [ ] End-game/credits sequence complete

---

## 3. Quality Assurance

### Testing
- [ ] Full regression test suite passed
- [ ] Zero S1 (Critical) bugs open
- [ ] Zero S2 (Major) bugs open (or documented exceptions)
- [ ] Soak test passed (8+ hours continuous play)
- [ ] Multiplayer stress test passed (if applicable)
- [ ] All critical user paths tested on every platform
- [ ] Edge cases tested (full storage, no network, suspend/resume)

**HGF-Web**: "every platform" is one target class — a phone browser; a soak run is a long scripted Playwright session, not an engine window left open; "full storage / no network" should include `localStorage` being unavailable or cleared. Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §7, §10.

### Platform Certification
- [ ] PC: Steam/Epic/GOG SDK requirements met
- [ ] Console: TRC/TCR/Lotcheck submission prepared
- [ ] Mobile: App Store/Play Store guidelines compliant
- [ ] Accessibility: minimum standards met (remapping, text scaling, colorblind)
- [ ] Age ratings obtained (ESRB, PEGI, regional)

**HGF-Web**: *(not HGF)* — there is no platform SDK and no certification submission for a plain H5 build; mark the PC / Console / Mobile items N/A unless the game is actually distributed through a host portal that has its own requirements (the provider SDKs live under `src/framework/hgf/platform/providers/`). Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §1, §11. Keep the accessibility and age-rating items.

### Performance
- [ ] Target FPS met on minimum spec hardware
- [ ] Load times within budget on all platforms
- [ ] Memory usage within budget on all platforms
- [ ] Network bandwidth within targets (if multiplayer)
- [ ] No frame hitches in critical gameplay moments

**HGF-Web**: "minimum spec hardware" is a mid-range phone browser, and "load times" start from the first request for a bundle the phone must download — check the `vite build` output size as part of this section. Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §10.

---

## 4. Store and Distribution

### Store Pages
- [ ] Store page copy finalized and proofread
- [ ] Screenshots current and per-platform resolution
- [ ] Trailers current and approved
- [ ] Key art and capsule images finalized
- [ ] System requirements accurate (PC)
- [ ] Pricing configured for all regions
- [ ] Pre-purchase/wishlist campaigns active (if applicable)

### Legal
- [ ] EULA finalized and approved by legal
- [ ] Privacy policy published and linked
- [ ] Third-party license attributions complete
- [ ] Music/audio licensing verified
- [ ] Trademark/IP clearance confirmed
- [ ] GDPR/CCPA compliance verified (data collection, consent, deletion)

---

## 5. Infrastructure

### Servers (if multiplayer/online)
- [ ] Production servers provisioned and load-tested
- [ ] Auto-scaling configured and tested
- [ ] Database backups configured
- [ ] CDN configured for content delivery
- [ ] DDoS protection active
- [ ] Monitoring and alerting configured

### Analytics and Monitoring
- [ ] Analytics pipeline verified and receiving data
- [ ] Crash reporting active and dashboard accessible
- [ ] Server monitoring dashboards live
- [ ] Key metrics tracked: DAU, session length, retention, crashes
- [ ] Alerts configured for critical thresholds

---

## 6. Community and Marketing

### Community Readiness
- [ ] Community guidelines published
- [ ] Moderation team briefed and tools ready
- [ ] Discord/forum/social channels set up
- [ ] FAQ and known issues page prepared
- [ ] Support email/ticketing system active

### Marketing
- [ ] Launch trailer published
- [ ] Press/influencer review keys distributed
- [ ] Social media launch posts scheduled
- [ ] Launch day blog post/dev update drafted
- [ ] Patch notes for launch version published

---

## 7. Operations

### Team Readiness
- [ ] On-call schedule set for first 72 hours post-launch
- [ ] Incident response playbook reviewed by team
- [ ] Rollback plan documented and tested
- [ ] Hotfix pipeline tested (can ship emergency fix within 4 hours)

**HGF-Web**: a fix ships as a new `dist/` from `npx vite build` (plus whatever the host uses to publish it) — there is no patcher and no engine version to bump; if the fix touched the runtime framework it must be made in `engines/hgf-web/framework/hgf/` and brought in with `hgf-sync.mjs`, never by editing the project's copy. Details: `${CLAUDE_PLUGIN_ROOT}/docs/engine-reference/hgf-web/ENGINE-CHANNEL.md` §8.
- [ ] Communication plan for launch issues (who posts, where, how fast)

### Day-One Plan
- [ ] Day-one patch prepared (if needed)
- [ ] Server unlock/go-live procedure documented
- [ ] Launch monitoring dashboard bookmarked by all leads
- [ ] War room/channel established for launch day

---

## Go / No-Go Decision

**Overall Status**: [READY / NOT READY / CONDITIONAL]

### Blocking Items
[List any items that must be resolved before launch]

### Conditional Items
[List items that have documented workarounds or accepted risk]

### Sign-Offs Required
- [ ] Creative Director — Content and experience quality
- [ ] Technical Director — Technical health and stability
- [ ] QA Lead — Quality and test coverage
- [ ] Producer — Schedule and overall readiness
- [ ] Release Manager — Build and deployment readiness
```

---

## Phase 5: Save Checklist

Present the completed checklist and summary to the user (total items, blocking items count, conditional items count, departments with incomplete sections).

If not in dry-run mode, ask: "May I write this to `production/releases/launch-checklist-[date].md`?"

If yes, write the file, creating directories as needed.

---

## Phase 6: Next Steps

- Run `/gate-check` to get a formal PASS/CONCERNS/FAIL verdict before launch.
- Coordinate sign-offs via `/team-release`.
