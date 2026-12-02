-- Iraqi Objection Bank: a fifth choice, "unverified", for objections where the rep is not sure
-- which Social Style raised them. The trainer can move the entry to a real style later.
-- The inline check in 20261127140000 is named workshop_objections_style_check by Postgres.

alter table public.workshop_objections drop constraint if exists workshop_objections_style_check;
alter table public.workshop_objections add constraint workshop_objections_style_check
  check (style in ('driver', 'expressive', 'amiable', 'analytical', 'unverified'));
