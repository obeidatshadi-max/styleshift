-- Iraqi Objection Bank: what kind of thing the doctor said, and whether the rep's reply worked.
-- kind: a real objection, an excuse (not the real reason), an interest sign, or a comment.
--   Existing rows become 'objection'.
-- real_reason: only for an excuse, what the rep thinks was really behind it.
-- outcome: did the rep's reply work (yes, a little, no). The API saves it only with a reply.
-- Re-runnable. RLS stays on with no policies; only /api/objections (service role) touches the table.

alter table public.workshop_objections
  add column if not exists kind text not null default 'objection',
  add column if not exists real_reason text,
  add column if not exists outcome text;

alter table public.workshop_objections drop constraint if exists workshop_objections_kind_check;
alter table public.workshop_objections add constraint workshop_objections_kind_check
  check (kind in ('objection', 'excuse', 'interest', 'comment'));

alter table public.workshop_objections drop constraint if exists workshop_objections_real_reason_check;
alter table public.workshop_objections add constraint workshop_objections_real_reason_check
  check (real_reason is null or (kind = 'excuse' and real_reason in ('price', 'no_time', 'other_company', 'no_trust', 'not_sure')));

alter table public.workshop_objections drop constraint if exists workshop_objections_outcome_check;
alter table public.workshop_objections add constraint workshop_objections_outcome_check
  check (outcome is null or outcome in ('yes', 'a_little', 'no'));
