-- Habilita criação e redefinição de senhas da equipe somente pela Edge Function.
-- Execute uma vez no SQL Editor do projeto Supabase.

create or replace function public.admin_create_staff_account(p_username text,p_password text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare normalized_username text := lower(trim(p_username));
begin
  if normalized_username !~ '^[a-z0-9._-]{3,40}$' or normalized_username = 'admin'
     or length(p_password) < 8 or length(p_password) > 256 then
    raise exception 'Dados de usuário inválidos.';
  end if;
  insert into public.staff_accounts(username,password_hash,role,active)
  values (normalized_username,extensions.crypt(p_password,extensions.gen_salt('bf',12)),'staff',true);
  return true;
exception when unique_violation then
  return false;
end;
$$;

create or replace function public.admin_reset_staff_password(p_username text,p_password text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare affected integer;
begin
  if lower(trim(p_username)) = 'admin' or length(p_password) < 8 or length(p_password) > 256 then
    raise exception 'Dados de senha inválidos.';
  end if;
  update public.staff_accounts
  set password_hash=extensions.crypt(p_password,extensions.gen_salt('bf',12))
  where username=lower(trim(p_username)) and role='staff';
  get diagnostics affected = row_count;
  return affected > 0;
end;
$$;

revoke all on function public.admin_create_staff_account(text,text) from public,anon,authenticated;
revoke all on function public.admin_reset_staff_password(text,text) from public,anon,authenticated;
grant execute on function public.admin_create_staff_account(text,text) to service_role;
grant execute on function public.admin_reset_staff_password(text,text) to service_role;
