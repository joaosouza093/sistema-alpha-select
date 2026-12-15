-- =====================================================================
-- Desempenho (dez/2026): o sistema ficou lento com ~3 mil participações.
-- As regras de acesso chamam app.kind() e app.company_id() para cada
-- linha de cada tabela consultada, e cada chamada fazia uma consulta em
-- users/companies. Agora o perfil do usuário é lido uma vez por
-- transação e guardado numa configuração local da transação
-- (app.ctx_cache = "uid|kind|company_id"), válida só para aquele
-- app.user_id. As regras de acesso não mudam.
-- =====================================================================

create or replace function app.kind() returns user_kind
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := app.uid();
  v_cache text := current_setting('app.ctx_cache', true);
  v_kind user_kind;
  v_company uuid;
begin
  if v_uid is null then
    return null;
  end if;
  if v_cache is not null and v_cache <> '' and split_part(v_cache, '|', 1) = v_uid::text then
    return nullif(split_part(v_cache, '|', 2), '')::user_kind;
  end if;
  select u.kind, u.company_id into v_kind, v_company
    from users u
    left join companies c on c.id = u.company_id
   where u.id = v_uid
     and u.is_active
     and (u.company_id is null or c.is_active);
  perform set_config('app.ctx_cache', v_uid::text || '|' || coalesce(v_kind::text, '') || '|' || coalesce(v_company::text, ''), true);
  return v_kind;
end $$;

create or replace function app.company_id() returns uuid
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_kind user_kind := app.kind(); -- preenche o cache
  v_cache text := current_setting('app.ctx_cache', true);
begin
  if v_kind is null then
    return null;
  end if;
  return nullif(split_part(v_cache, '|', 3), '')::uuid;
end $$;

revoke all on function app.kind(), app.company_id() from public;
grant execute on function app.kind(), app.company_id() to alpha_app;

-- Processos em que o usuário participa (mesma regra de antes), lidos uma vez
-- por transação: app.member_cache = "uid|id1,id2,...".
create or replace function app.is_member(p_process uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := app.uid();
  v_cache text := current_setting('app.member_cache', true);
  v_list text;
begin
  if v_uid is null or p_process is null or app.kind() is null then
    return false;
  end if;
  if v_cache is not null and v_cache <> '' and split_part(v_cache, '|', 1) = v_uid::text then
    v_list := split_part(v_cache, '|', 2);
  else
    select coalesce(string_agg(m.process_id::text, ','), '') into v_list
      from process_members m
      join processes pr on pr.id = m.process_id
     where m.user_id = v_uid
       and (app.is_alpha() or pr.company_id = app.company_id());
    perform set_config('app.member_cache', v_uid::text || '|' || v_list, true);
  end if;
  return position(p_process::text in v_list) > 0;
end $$;

revoke all on function app.is_member(uuid) from public;
grant execute on function app.is_member(uuid) to alpha_app;
