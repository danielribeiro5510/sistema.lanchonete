-- Adiciona opções individuais para água e refrigerantes.
-- Execute uma vez no SQL Editor do Supabase.
insert into public.restaurant_products(id,category,name,description,sale_price) values
  ('agua-com-gas','Bebidas','Água com gás','500 ml',6.00),
  ('coca-cola','Bebidas','Coca-Cola','Lata 350 ml',8.00),
  ('coca-cola-zero','Bebidas','Coca-Cola Zero','Lata 350 ml',8.00)
on conflict(id) do nothing;
