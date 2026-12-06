# Objection Bank: what kind of thing the doctor said (2026-12-06)

## Why
The bank only collected objections. Reps also hear excuses (not the real reason), interest
signs and telling comments. Tagging the kind, and whether the rep's reply worked, lets the
trainer pull out the replies that work best with Iraqi private-clinic doctors.

## Owner's rules
- Private clinic visits only: no setting field.
- Filled during the workshop and after it, on the same page and phone. The entry date
  already separates the two; no extra field.
- Simple: only taps, no new text fields. Plain English for non-native speakers, Arabic beside it.

## Approaches
1. **Extend the existing form and table (chosen).** One board, one trainer page, counts stay possible.
2. A second page for signals: splits the data the trainer and the AI Doctor read.
3. Free tags: impossible to count reliably.

## Design
Migration `20261206120000_workshop_objections_kind.sql` adds:
- `kind` text not null default `'objection'`: `objection | excuse | interest | comment`.
  The 76+ existing rows become `objection`.
- `real_reason` text null: `price | no_time | other_company | no_trust | not_sure`; only
  when `kind = 'excuse'` (table check).
- `outcome` text null: `yes | a_little | no`; the API saves it only with a reply.

Rep page (`public/objections.html`), new taps:
- "What did the doctor say?" (required): Real objection / Excuse (not the real reason) /
  Interest sign / Comment.
- If Excuse: "What was the real reason?" (optional): Price / No time / Uses another company /
  Doesn't trust it / Not sure.
- If a reply is written: "Did it work?" (optional): Yes / A little / No.
- Subtitle says private clinic visits. Board cards show the kind and the result.

API `/api/objections`: validates and stores the three fields; drops `real_reason` unless
excuse, drops `outcome` without a reply.

Trainer page: shows kind, real reason and result; filter by kind; trainer can change the
kind; a "Replies that worked" list per kind and style, ranked Yes before A little, from
approved and pending entries with a reply and a result.

## Not in scope
AI Doctor use of the new kinds (PR #137 still open); specialty or product fields.

## Verification
Route tests (rep + trainer), a DB test for the new checks, page checked in a browser at
phone width in EN and AR labels.
