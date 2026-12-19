-- "شلون تفكّر؟ · بنك الأسئلة الذكية" (public/thinking.html and public/thinking-trainer.html).
-- Reps contribute how they ask, discuss and think, in their own Iraqi Arabic, without a StyleShift
-- account. Separate from the Objection Bank (workshop_objections): its own tables, bucket and trainer key.
--
-- thinking_items         the bank: seed rows (Paul and Elder's nine standards, Iraqi adaptations) and
--                        trainer revisions. The source wording (text_ar) is never overwritten; trainer
--                        edits go to trainer_text_ar and bump version. Seeded by the trainer page
--                        ("load the seed bank") or src/lib/thinking-seed.ts seedInsertSql(): an id that
--                        exists is never touched again, so trainer edits survive a re-seed.
-- thinking_participants  one row per browser (owner_hash = SHA-256 of the browser's secret key): optional
--                        profile and the CURRENT consent. Every read and export checks consent here.
-- thinking_contributions one row per answer or skip. Reference, raw speech-to-text, the rep's edit and
--                        the trainer's edit are separate columns; raw columns are never overwritten.
--
-- RLS on with no policies: only the /api/thinking routes (service role) touch these tables.
-- Re-runnable.

create table if not exists public.thinking_items (
  id text primary key check (id ~ '^[A-Z0-9-]{1,16}$'),
  skill text check (skill is null or skill in ('clarity','accuracy','precision','relevance','depth','breadth','logic','significance','fairness')),
  code text not null check (char_length(code) between 1 and 8),
  kind text not null check (kind in ('situation','guided','worksheet','practice','alternate','extra_scenario','feedback_example','context','base_situation','register')),
  source_group text not null check (source_group in ('situations','worksheet_set','practice_set','intro_table','extra_scenario','trainer_feedback','d_context_bank','registers','trainer_added')),
  intended_skill text check (intended_skill is null or intended_skill in ('clarity','accuracy','precision','relevance','depth','breadth','logic','significance','fairness')),
  version integer not null default 1 check (version >= 1),
  seed_version integer,
  text_ar text not null check (char_length(text_ar) between 1 and 1200),
  text_ar_f text not null default '' check (char_length(text_ar_f) <= 1200),
  trainer_text_ar text not null default '' check (char_length(trainer_text_ar) <= 1200),
  trainer_text_ar_f text not null default '' check (char_length(trainer_text_ar_f) <= 1200),
  meta jsonb not null default '{}'::jsonb,
  trainer_only boolean not null default false,
  linked_to text[] not null default '{}',
  flags text[] not null default '{}',
  suggested_revision text not null default '' check (char_length(suggested_revision) <= 500),
  source_note text not null default '' check (char_length(source_note) <= 300),
  provenance text not null default 'seed' check (provenance in ('seed','trainer')),
  review_status text not null default 'pending' check (review_status in ('pending','needs_review','approved','rejected','duplicate')),
  duplicate_of text,
  review_note text not null default '' check (char_length(review_note) <= 500),
  -- An approval counts only while approved_version = version (any later edit makes it stale).
  approved_version integer,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists thinking_items_skill_idx on public.thinking_items (skill, kind);
alter table public.thinking_items enable row level security;

create table if not exists public.thinking_participants (
  owner_hash text primary key check (owner_hash ~ '^[0-9a-f]{64}$'),
  pseudonym text not null default '' check (char_length(pseudonym) <= 40),
  region text not null default '' check (region in ('','baghdad','north','kurdistan','west','middle_euphrates','south','outside_iraq')),
  role text not null default '' check (role in ('','medical_rep','senior_rep','supervisor','manager','trainer','other')),
  experience_band text not null default '' check (experience_band in ('','lt1','1to3','3to5','5to10','gt10')),
  therapy_area text not null default '' check (char_length(therapy_area) <= 60),
  language_mix text not null default '' check (language_mix in ('','mostly_arabic','arabic_some_english','mixed','mostly_english')),
  consent_version text not null default '' check (char_length(consent_version) <= 20),
  -- Text consent is required to submit. Audio retention and model training are separate and optional.
  consent_text_at timestamptz,
  consent_audio boolean not null default false,
  consent_training boolean not null default false,
  consent_updated_at timestamptz,
  -- The spontaneous block (mode C) was finished or skipped: references and hints unlock after this.
  c_block_done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.thinking_participants enable row level security;

create table if not exists public.thinking_contributions (
  id uuid primary key default gen_random_uuid(),
  -- Made by the browser per answer, so a retried submit returns the first row instead of a copy.
  client_id uuid not null,
  owner_hash text not null references public.thinking_participants (owner_hash) on delete cascade,
  session_id uuid,
  item_id text not null references public.thinking_items (id),
  item_version integer not null default 1,
  context_id text references public.thinking_items (id),
  mode text not null check (mode in ('A','B','C','D')),
  skill text check (skill is null or skill in ('clarity','accuracy','precision','relevance','depth','breadth','logic','significance','fairness')),
  register_choice text check (register_choice is null or register_choice in ('R1','R2','R3','R4','R5')),
  skipped boolean not null default false,
  -- A hint (or the H question) was on screen: the answer is guided, not spontaneous.
  guided boolean not null default false,
  exposure_item text not null default 'unknown' check (exposure_item in ('none','seen','unknown')),
  exposure_skill text not null default 'unknown' check (exposure_skill in ('none','seen','unknown')),
  input_method text not null default 'typed' check (input_method in ('typed','voice','voice_edited','none')),
  -- Only a voice answer in mode A counts as read speech.
  is_read_speech boolean not null default false,
  address_form text not null default 'm' check (address_form in ('m','f')),
  reference_text text not null default '' check (char_length(reference_text) <= 1200),
  raw_asr text not null default '' check (char_length(raw_asr) <= 1000),
  participant_text text not null default '' check (char_length(participant_text) <= 1000),
  rationale text not null default '' check (char_length(rationale) <= 600),
  duration_ms integer check (duration_ms is null or duration_ms between 0 and 120000),
  audio_path text not null default '',
  consent_version text not null default '',
  -- Trainer side. Raw columns above are never overwritten by a review.
  search_text text not null default '',
  content_version integer not null default 1,
  review_status text not null default 'pending' check (review_status in ('pending','needs_review','approved','rejected','duplicate')),
  approved_version integer,
  trainer_text text not null default '' check (char_length(trainer_text) <= 1000),
  labels text[] not null default '{}',
  demonstrated_skills text[] not null default '{}',
  evidence text not null default '' check (char_length(evidence) <= 600),
  unclear boolean not null default false,
  notes text not null default '' check (char_length(notes) <= 1000),
  alt_interpretation text not null default '' check (char_length(alt_interpretation) <= 600),
  sensitive boolean not null default false,
  duplicate_of uuid,
  annotations jsonb not null default '{}'::jsonb,
  reviewed_at timestamptz,
  is_demo boolean not null default false,
  provenance text not null default 'participant' check (provenance in ('participant','demo')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_hash, client_id),
  constraint thinking_contributions_read_speech_check
    check (not is_read_speech or (mode = 'A' and input_method in ('voice','voice_edited'))),
  constraint thinking_contributions_answer_check
    check (skipped or char_length(participant_text) > 0 or register_choice is not null)
);

create index if not exists thinking_contributions_owner_idx on public.thinking_contributions (owner_hash, created_at desc);
create index if not exists thinking_contributions_review_idx on public.thinking_contributions (review_status, created_at desc);
create index if not exists thinking_contributions_item_idx on public.thinking_contributions (item_id, mode);
alter table public.thinking_contributions enable row level security;

-- Private recordings, only for reps who ticked "keep my recording". Path "<contribution id>.<ext>".
-- No storage policies: the trainer plays a clip through a short-lived signed URL from the API.
insert into storage.buckets (id, name, public)
values ('thinking-audio', 'thinking-audio', false)
on conflict (id) do nothing;

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute $q$update storage.buckets set public = false, file_size_limit = 2097152,
      allowed_mime_types = array['audio/*', 'video/webm', 'video/mp4']
      where id = 'thinking-audio'$q$;
  end if;
end $$;
