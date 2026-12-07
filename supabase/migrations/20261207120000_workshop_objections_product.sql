-- Iraqi Objection Bank: the product the doctor was talking about, so the trainer can see which
-- objections each product gets, by Social Style. Free text typed by the rep ("General" when no product).
-- Existing rows get an empty product. Re-runnable. RLS stays on with no policies; only the
-- /api/objections routes (service role) touch the table.

alter table public.workshop_objections
  add column if not exists product text not null default '';

alter table public.workshop_objections drop constraint if exists workshop_objections_product_check;
alter table public.workshop_objections add constraint workshop_objections_product_check
  check (char_length(product) <= 80);
