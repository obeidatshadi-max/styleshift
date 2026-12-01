-- Iraqi Objection Bank: trainer review.
-- Before any entry is used in the app (for example as AI Doctor wording), a trainer
-- checks it on public/objections-trainer.html: approve or reject, fix the style tag or
-- typos, rate realism, add a note. The page talks only to /api/objections/trainer, which
-- needs the OBJECTIONS_TRAINER_KEY secret. RLS stays on with no policies.

alter table public.workshop_objections
  add column if not exists review_status text not null default 'pending'
    check (review_status in ('pending', 'approved', 'rejected')),
  add column if not exists trainer_realism smallint
    check (trainer_realism between 1 and 5),
  add column if not exists trainer_note text not null default ''
    check (char_length(trainer_note) <= 300),
  add column if not exists reviewed_at timestamptz;

create index if not exists workshop_objections_review_idx
  on public.workshop_objections (review_status, created_at desc);
