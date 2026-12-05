-- Key message practice: record whether the rep spoke the attempt (a transcript) or wrote it,
-- so a manager reading a shared attempt knows which. Rows saved before this were not recorded,
-- so they stay null (unknown) rather than being marked written.
alter table public.key_message_attempts
  add column if not exists spoken boolean;
