-- Guarda o usuário que criou cada pedido para exibi-lo no atendimento e no caixa.
-- Execute uma vez no SQL Editor do Supabase.
alter table public.orders
  add column if not exists created_by text;
