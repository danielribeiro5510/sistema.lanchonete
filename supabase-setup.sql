-- Execute uma vez no Supabase: SQL Editor > New query > Run.
-- O app exige usuários autenticados e cada funcionário deve ter uma conta criada no painel do Supabase.
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id text not null,
  table_number integer not null check (table_number between 1 and 12),
  items jsonb not null default '[]'::jsonb,
  note text not null default '',
  closed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orders enable row level security;
grant select, insert, update on public.orders to authenticated;

create policy "Equipe autenticada consulta pedidos"
on public.orders for select to authenticated using (true);

create policy "Equipe autenticada cria pedidos"
on public.orders for insert to authenticated with check (auth.uid() is not null);

create policy "Equipe autenticada atualiza pedidos"
on public.orders for update to authenticated using (auth.uid() is not null) with check (auth.uid() is not null);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;
