-- Mesa Certa: perfis de acesso e catálogo com custos para o administrador.
-- Execute no SQL Editor do projeto Supabase antes de publicar a nova versão.

alter table public.staff_accounts add column if not exists role text not null default 'staff';
alter table public.staff_accounts drop constraint if exists staff_accounts_role_check;
alter table public.staff_accounts add constraint staff_accounts_role_check check (role in ('staff','admin'));

create table if not exists public.restaurant_products (
  id text primary key,
  category text not null,
  name text not null unique,
  description text not null default '',
  sale_price numeric(10,2) not null check (sale_price >= 0),
  cost_price numeric(10,2) check (cost_price is null or cost_price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.restaurant_products enable row level security;
revoke all on public.restaurant_products from anon, authenticated;
grant select, insert, update on public.restaurant_products to service_role;

insert into public.restaurant_products(id,category,name,description,sale_price) values
 ('coxinha-da-casa','Entradas','Coxinha da casa','Frango cremoso · 6 unidades',24.90),
 ('bruschetta','Entradas','Bruschetta','Tomate, manjericão e parmesão',29.90),
 ('batata-rustica','Entradas','Batata rústica','Alecrim e molho da casa',32.00),
 ('parmegiana-da-casa','Pratos principais','Parmegiana da casa','Arroz e fritas',54.90),
 ('risoto-de-cogumelos','Pratos principais','Risoto de cogumelos','Arroz arbóreo · parmesão',58.00),
 ('hamburguer-artesanal','Pratos principais','Hambúrguer artesanal','Queijo, cebola caramelizada e fritas',49.90),
 ('picanha-na-chapa','Pratos principais','Picanha na chapa','Arroz, farofa e vinagrete',78.00),
 ('agua-sem-gas','Bebidas','Água sem gás','500 ml',6.00),
 ('refrigerante','Bebidas','Refrigerante','Lata 350 ml',8.00),
 ('suco-natural','Bebidas','Suco natural','Laranja ou limão',12.00),
 ('cerveja-lager','Bebidas','Cerveja lager','Long neck 330 ml',14.00)
on conflict(id) do nothing;

-- Rode esta query separadamente depois de escolher sua senha.
-- Digite sua senha forte no lugar do texto de exemplo e execute:
-- insert into public.staff_accounts(username,password_hash,role)
-- values ('admin',extensions.crypt('ESCOLHA_SUA_SENHA_FORTE',extensions.gen_salt('bf',12)),'admin')
-- on conflict(username) do update set password_hash=excluded.password_hash, role='admin', active=true;
