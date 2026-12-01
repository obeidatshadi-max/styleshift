-- Iraqi Objection Bank: keep the rep's voice recording, only with consent.
-- After recording an objection the rep can tick "keep my recording". The page then uploads
-- the clip through /api/objections/audio (service role) to the private bucket below, at
-- "<objection id>.<ext>". The trainer plays it on objections-trainer.html through a
-- short-lived signed URL. Rejecting an entry deletes its clip.
-- No storage policies: no browser can read, list or write the bucket directly.

insert into storage.buckets (id, name, public)
values ('objection-audio', 'objection-audio', false)
on conflict (id) do nothing;

-- 2 MB per clip (about a minute), audio types only. The columns exist on Supabase; the local
-- test database models a smaller storage schema, so set them only where they exist.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute $q$update storage.buckets set public = false, file_size_limit = 2097152,
      allowed_mime_types = array['audio/*', 'video/webm', 'video/mp4']
      where id = 'objection-audio'$q$;
  end if;
end $$;

alter table public.workshop_objections
  add column if not exists audio_path text not null default '',
  add column if not exists audio_consent_at timestamptz;
