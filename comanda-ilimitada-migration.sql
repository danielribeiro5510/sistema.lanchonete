-- Permite comandas adicionais além das 12 iniciais.
-- Execute uma vez no SQL Editor do Supabase antes de publicar o novo app.
alter table public.orders
  drop constraint if exists orders_table_number_check;

alter table public.orders
  drop constraint if exists orders_table_number_positive_check;

alter table public.orders
  add constraint orders_table_number_positive_check
  check (table_number >= 1);
