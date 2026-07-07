create table if not exists public.creator_profiles (
  wallet text primary key check (wallet ~ '^0x[0-9a-fA-F]{40}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  display_name text not null,
  website_url text,
  social_handle text,
  bio text,
  last_signed_message text,
  last_signature text
);

alter table public.creator_profiles enable row level security;

drop policy if exists "Allow public creator profile reads" on public.creator_profiles;
drop policy if exists "Allow service creator profile writes" on public.creator_profiles;

create policy "Allow public creator profile reads"
  on public.creator_profiles for select
  using (true);

create policy "Allow service creator profile writes"
  on public.creator_profiles for all
  to service_role
  using (true)
  with check (true);
