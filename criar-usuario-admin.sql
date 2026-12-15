-- Execute esta query uma vez no SQL Editor do Supabase, depois da migration.
-- Troque SOMENTE o texto ESCOLHA_SUA_SENHA por uma senha forte sua.
-- Não compartilhe a senha nem salve este arquivo preenchido no GitHub.
insert into public.staff_accounts(username,password_hash,role)
values ('admin',extensions.crypt('ESCOLHA_SUA_SENHA',extensions.gen_salt('bf',12)),'admin')
on conflict(username) do update
set password_hash=excluded.password_hash, role='admin', active=true;
