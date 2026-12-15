-- Execute no SQL Editor do Supabase antes de publicar o código novo.
-- Mantém os pedidos antigos; adiciona o nome opcional da comanda.
alter table public.orders
  add column if not exists customer_name text not null default '';
