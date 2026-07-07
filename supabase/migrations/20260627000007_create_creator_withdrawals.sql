create table if not exists public.creator_withdrawals (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  creator_wallet text not null check (creator_wallet ~ '^0x[0-9a-fA-F]{40}$'),
  payout_wallet text not null check (payout_wallet ~ '^0x[0-9a-fA-F]{40}$'),
  amount_atoms bigint not null check (amount_atoms > 0),
  amount_usdc text not null,
  source_chain text not null default 'arcTestnet',
  destination_chain text not null default 'arcTestnet',
  tx_hash text,
  status text not null default 'submitted' check (status in ('submitted', 'confirmed', 'failed')),
  raw jsonb not null default '{}'::jsonb
);

alter table public.creator_withdrawals enable row level security;

create policy "Allow public read access"
  on public.creator_withdrawals for select
  using (true);

create policy "Allow service creator withdrawal writes"
  on public.creator_withdrawals for all
  to service_role
  using (true)
  with check (true);
