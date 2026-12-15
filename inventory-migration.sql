-- Mesa Certa: estoque em unidades, com escrita somente pelo administrador via Edge Function.
create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  category text not null check (length(trim(category)) between 1 and 50),
  name text not null check (length(trim(name)) between 1 and 100),
  product_id text references public.restaurant_products(id) on delete set null,
  quantity integer not null default 0 check (quantity >= 0),
  unit text not null default 'unidades' check (unit = 'unidades'),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.inventory_items
  add column if not exists product_id text references public.restaurant_products(id) on delete set null;

create unique index if not exists inventory_items_active_name_idx
  on public.inventory_items (lower(name))
  where active = true;
create unique index if not exists inventory_items_active_product_idx
  on public.inventory_items (product_id)
  where active = true and product_id is not null;

alter table public.inventory_items enable row level security;
revoke all on public.inventory_items from anon, authenticated;
grant select, insert, update on public.inventory_items to service_role;

alter table public.orders
  add column if not exists inventory_sent jsonb not null default '{}'::jsonb;

create or replace function public.send_order_with_inventory(p_order_id uuid, p_restaurant_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_line jsonb;
  v_item_id uuid;
  v_quantity integer;
  v_new_quantities jsonb := '{}'::jsonb;
  v_change record;
  v_stock_name text;
begin
  select * into v_order
  from public.orders
  where id = p_order_id and restaurant_id = p_restaurant_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'Pedido não encontrado.';
  end if;
  if v_order.closed then
    raise exception using errcode = 'P0001', message = 'A conta já foi fechada.';
  end if;

  for v_line in select value from jsonb_array_elements(coalesce(v_order.items, '[]'::jsonb))
  loop
    v_quantity := greatest(0, coalesce((v_line->>'qty')::integer, 0));
    if v_quantity = 0 then continue; end if;

    select item.id into v_item_id
    from public.inventory_items item
    where item.active = true
      and (
        (item.product_id is not null and item.product_id = nullif(v_line->>'product_id',''))
        or (item.product_id is null and lower(item.name) = lower(trim(coalesce(v_line->>'name',''))))
      )
    order by item.product_id nulls last
    limit 1;

    if found then
      v_new_quantities := jsonb_set(
        v_new_quantities,
        array[v_item_id::text],
        to_jsonb(coalesce((v_new_quantities->>v_item_id::text)::integer,0) + v_quantity),
        true
      );
    end if;
  end loop;

  for v_change in
    select coalesce(previous_rows.item_id,next_rows.item_id)::uuid as item_id,
           coalesce(previous_rows.quantity,0)::integer as old_quantity,
           coalesce(next_rows.quantity,0)::integer as new_quantity
    from jsonb_each_text(coalesce(v_order.inventory_sent,'{}'::jsonb)) as previous_rows(item_id,quantity)
    full join jsonb_each_text(v_new_quantities) as next_rows(item_id,quantity) using (item_id)
  loop
    v_quantity := v_change.new_quantity - v_change.old_quantity;
    if v_quantity > 0 then
      update public.inventory_items
      set quantity = quantity - v_quantity, updated_at = now()
      where id = v_change.item_id and active = true and quantity >= v_quantity
      returning name into v_stock_name;
      if not found then
        select name into v_stock_name from public.inventory_items where id = v_change.item_id;
        raise exception using errcode = 'P0001', message = format('Estoque insuficiente para %s.', coalesce(v_stock_name,'item'));
      end if;
    elsif v_quantity < 0 then
      update public.inventory_items
      set quantity = quantity - v_quantity, updated_at = now()
      where id = v_change.item_id;
    end if;
  end loop;

  update public.orders
  set inventory_sent = v_new_quantities, updated_at = now()
  where id = p_order_id;

  return jsonb_build_object('ok',true);
end;
$$;

revoke all on function public.send_order_with_inventory(uuid,text) from public, anon, authenticated;
grant execute on function public.send_order_with_inventory(uuid,text) to service_role;
