# Objection Bank kinds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reps tag what the doctor said (objection, excuse, interest sign, comment), the real reason behind an excuse, and whether their reply worked; the trainer sees and ranks the replies that worked.

**Architecture:** Three nullable/defaulted columns on `workshop_objections`; shared value lists in `src/lib/objection-board.ts`; rep and trainer routes validate them; the two static pages get tap rows.

**Tech Stack:** Next.js route handlers, Supabase (service role), vitest, PGlite test DB, static HTML pages.

**Spec:** `docs/superpowers/specs/2026-12-06-objection-kinds-design.md`

## Global Constraints
- Values: kind `objection | excuse | interest | comment` (default `objection`); real_reason `price | no_time | other_company | no_trust | not_sure`; outcome `yes | a_little | no`.
- Labels: "Real objection", "Excuse (not the real reason)", "Interest sign", "Comment"; "What was the real reason?": "Price", "No time", "Uses another company", "Doesn't trust it", "Not sure"; "Did it work?": "Yes", "A little", "No". Arabic beside each.
- No new text fields. Private clinics only. Migration must be re-runnable (`if not exists`).

## Review Focus
- Old browser (cached page) posts without `kind`: saved as `objection`, not rejected.
- `real_reason` sent with a non-excuse kind: dropped, not a DB error.
- `outcome` sent with an empty reply: dropped.
- Trainer changes kind away from excuse: `real_reason` cleared so the table check holds.
- Unknown value for any field: 400 with a plain message.

---

### Task 1: Migration + shared lists
**Files:** Create `supabase/migrations/20261206120000_workshop_objections_kind.sql`; Modify `src/lib/objection-board.ts`; Test `src/test/db/workshopObjectionsKind.test.ts`
**Produces:** `OBJECTION_KINDS`, `REAL_REASONS`, `OUTCOMES` (readonly string tuples) from `@/lib/objection-board`.
- [ ] DB test: default kind is `objection`; unknown kind rejected; real_reason with kind `objection` rejected; real_reason with `excuse` accepted; unknown outcome rejected.
- [ ] Run, see fail; write migration (check `real_reason is null or kind = 'excuse'`); run, pass; commit.

### Task 2: Rep route
**Files:** Modify `src/app/api/objections/route.ts`, `route.test.ts`
- [ ] Tests: add stores kind/real_reason/outcome; missing kind → `objection`; real_reason dropped unless excuse; outcome dropped without rebuttal; unknown kind/reason/outcome → 400; GET returns the three columns.
- [ ] Implement; run tests; commit.

### Task 3: Trainer route
**Files:** Modify `src/app/api/objections/trainer/route.ts`, `route.test.ts`
- [ ] Tests: review can set kind; unknown kind → 400; kind changed from excuse clears real_reason; GET returns the three columns.
- [ ] Implement; run; commit.

### Task 4: Pages
**Files:** Modify `public/objections.html`, `public/objections-trainer.html`
- [ ] Rep page: kind pills (required), reason pills shown only for excuse, outcome pills shown only when reply has text; subtitle says private clinic visits; card shows kind and result; reset after submit.
- [ ] Trainer page: kind filter, kind select per entry, reason + result shown, "Replies that worked" list per kind and style (Yes before A little).
- [ ] Check both pages in a browser at 390px against a local dev server with faked API; commit.
