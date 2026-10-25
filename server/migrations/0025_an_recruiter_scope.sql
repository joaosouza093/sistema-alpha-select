-- Escopo do recrutador AN: somente candidatos que ele cadastrou, sem acesso a
-- processos, empresas, faturamento, admissão, comentários ou dados internos.

alter table users drop constraint users_company_matches_kind;
alter table users add constraint users_company_matches_kind
  check ((kind in ('alpha_admin', 'alpha_staff', 'an_recruiter')) = (company_id is null));

create or replace function app.is_an_recruiter() returns boolean
language sql stable as $$ select coalesce(app.kind() = 'an_recruiter', false) $$;
revoke all on function app.is_an_recruiter() from public;
grant execute on function app.is_an_recruiter() to alpha_app;

-- O campo de feedback é deliberadamente separado das observações internas do Alpha.
create table candidate_feedback (
  id           uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references candidates (id) on delete cascade,
  author_id    uuid not null references users (id) on delete restrict,
  body         text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at   timestamptz not null default now()
);
create index candidate_feedback_candidate_idx on candidate_feedback (candidate_id, created_at desc);
alter table candidate_feedback enable row level security;
revoke all on candidate_feedback from public;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on candidate_feedback from %I', r);
    end if;
  end loop;
end $$;

-- A função é SECURITY DEFINER para ser segura também quando usada dentro da RLS.
create or replace function app.can_view_candidate(p_candidate uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.is_admin()
      or (app.is_an_recruiter() and exists (
            select 1 from candidates c where c.id = p_candidate and c.created_by = app.uid()
         ))
      or (app.kind() = 'alpha_staff' and (
            exists (select 1 from candidates c where c.id = p_candidate and c.created_by = app.uid())
         or exists (select 1 from applications a where a.candidate_id = p_candidate and app.is_member(a.process_id))
      ))
$$;
revoke all on function app.can_view_candidate(uuid) from public;
grant execute on function app.can_view_candidate(uuid) to alpha_app;

-- Recrutadores não entram em processos nem podem ser responsáveis por participações.
create or replace function app.tg_members_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user users%rowtype;
  v_company uuid;
begin
  select * into v_user from users where id = new.user_id;
  select company_id into v_company from processes where id = new.process_id;

  if v_user.kind = 'an_recruiter' then
    raise exception 'O perfil de recrutador AN não pode ser vinculado a processos.' using errcode = 'AS403';
  end if;
  if v_user.kind in ('client_user', 'client_manager') and v_user.company_id is distinct from v_company then
    raise exception 'O usuário não pertence à empresa deste processo.' using errcode = 'AS422';
  end if;

  if tg_op = 'UPDATE' and (new.user_id <> old.user_id or new.process_id <> old.process_id) then
    raise exception 'Vínculo não pode ser transferido.' using errcode = 'AS422';
  end if;

  if tg_op = 'INSERT' and current_user = 'alpha_app' then
    new.added_by := app.uid();
  end if;
  return new;
end $$;

create or replace function app.valid_owner(p_process uuid, p_owner uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from users u
      left join companies c on c.id = u.company_id
     where u.id = p_owner and u.is_active and u.kind <> 'an_recruiter'
       and (u.company_id is null or c.is_active)
       and (
         u.kind = 'alpha_admin'
         or exists (
           select 1 from process_members m join processes pr on pr.id = m.process_id
            where m.process_id = p_process and m.user_id = u.id
              and (u.company_id is null or u.company_id = pr.company_id)
         )
       )
  )
$$;
revoke all on function app.valid_owner(uuid, uuid) from public;
grant execute on function app.valid_owner(uuid, uuid) to alpha_app;

-- Defesa adicional no banco: o usuário AN só pode criar o próprio cadastro
-- mínimo e, depois, atualizar nome/e-mail/telefone. Campos novos não nulos
-- também são negados por padrão até revisão explícita desta regra.
create or replace function app.tg_an_candidate_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  v_remaining jsonb;
begin
  if current_user <> 'alpha_app' or not app.is_an_recruiter() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.created_by is distinct from app.uid() then
      raise exception 'O recrutador AN só pode cadastrar candidatos no próprio escopo.' using errcode = 'AS403';
    end if;
    -- A lista inclui apenas campos permitidos e metadados gerados pelo banco.
    v_remaining := to_jsonb(new) - array[
      'id', 'full_name', 'email', 'phone', 'created_by', 'created_at', 'updated_at', 'version', 'unsubscribe_token'
    ];
    if exists (
      select 1 from jsonb_each(v_remaining) as field(key, value)
       where field.value not in ('null'::jsonb, '[]'::jsonb, '{}'::jsonb)
         and not (field.key = 'source' and field.value = '"interno"'::jsonb)
    ) then
      raise exception 'O perfil AN só pode cadastrar nome, e-mail e telefone do candidato.' using errcode = 'AS403';
    end if;
    -- O token de descadastro é sempre criado pelo servidor e não é escolhido pelo usuário.
    new.unsubscribe_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    return new;
  end if;

  if (to_jsonb(new) - array['full_name', 'email', 'phone', 'updated_at', 'version'])
     is distinct from
     (to_jsonb(old) - array['full_name', 'email', 'phone', 'updated_at', 'version']) then
    raise exception 'O perfil AN só pode alterar nome, e-mail e telefone do candidato.' using errcode = 'AS403';
  end if;
  return new;
end $$;
revoke all on function app.tg_an_candidate_guard() from public;
create trigger candidates_an_guard before insert or update on candidates
  for each row execute function app.tg_an_candidate_guard();

-- Reaplica as políticas de candidato com o helper de escopo compartilhado.
drop policy candidates_read on candidates;
create policy candidates_read on candidates for select to alpha_app
  using (
    app.is_admin()
    or (app.is_an_recruiter() and created_by = app.uid())
    or (app.kind() = 'alpha_staff' and (
         created_by = app.uid()
         or exists (select 1 from applications a where a.candidate_id = candidates.id and app.is_member(a.process_id))
       ))
  );

drop policy candidates_insert on candidates;
create policy candidates_insert on candidates for insert to alpha_app
  with check ((app.is_alpha() or app.is_an_recruiter()) and created_by = app.uid());

-- AN lê apenas seus próprios documentos; documentos de antecedentes nunca são
-- visíveis a clientes, mesmo diante de um vínculo compartilhado incorreto.
create or replace function app.can_view_document(p_document uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from documents d
     where d.id = p_document
       and (
         (app.is_alpha() and app.can_view_candidate(d.candidate_id))
         or (app.is_an_recruiter() and app.can_view_candidate(d.candidate_id) and d.uploaded_by = app.uid())
         or exists (
           select 1
             from application_documents ad
             join applications a on a.id = ad.application_id
            where ad.document_id = d.id
              and ad.shared_with_client
              and d.kind <> 'antecedentes_criminais'
              and app.can_view_process(a.process_id)
         )
       )
  )
$$;
revoke all on function app.can_view_document(uuid) from public;
grant execute on function app.can_view_document(uuid) to alpha_app;

drop policy documents_read on documents;
create policy documents_read on documents for select to alpha_app
  using (
    (app.is_alpha() and app.can_view_candidate(candidate_id))
    or (app.is_an_recruiter() and app.can_view_candidate(candidate_id) and uploaded_by = app.uid())
    or (kind <> 'antecedentes_criminais' and exists (
          select 1 from application_documents ad
          join applications a on a.id = ad.application_id
          where ad.document_id = documents.id and ad.shared_with_client and app.can_view_process(a.process_id)
        ))
  );

drop policy documents_insert on documents;
create policy documents_insert on documents for insert to alpha_app
  with check (
    (app.is_alpha() or app.is_an_recruiter())
    and app.can_view_candidate(candidate_id)
    and uploaded_by = app.uid()
    and (not app.is_an_recruiter() or kind in ('curriculo', 'antecedentes_criminais'))
  );

drop policy documents_delete on documents;
create policy documents_delete on documents for delete to alpha_app
  using (
    app.is_admin()
    or ((app.is_alpha() or app.is_an_recruiter())
        and app.can_view_candidate(candidate_id)
        and uploaded_by = app.uid())
  );

-- O usuário da aplicação só enxerga os metadados e feedback do candidato
-- autorizado; somente o AN autor pode criar feedback. Não há UPDATE/DELETE.
create policy candidate_feedback_read on candidate_feedback for select to alpha_app
  using (app.can_view_candidate(candidate_id));
create policy candidate_feedback_insert on candidate_feedback for insert to alpha_app
  with check (app.is_an_recruiter() and app.can_view_candidate(candidate_id) and author_id = app.uid());
grant select, insert on candidate_feedback to alpha_app;

-- Bloqueia em nível de banco qualquer tentativa de compartilhar um antecedente.
create or replace function app.tg_private_criminal_document() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.shared_with_client and exists (
    select 1 from documents d where d.id = new.document_id and d.kind = 'antecedentes_criminais'
  ) then
    raise exception 'Documentos de antecedentes criminais não podem ser compartilhados com clientes.' using errcode = 'AS403';
  end if;
  return new;
end $$;
revoke all on function app.tg_private_criminal_document() from public;
create trigger application_documents_private_criminal
  before insert or update on application_documents
  for each row execute function app.tg_private_criminal_document();

-- Módulos novos não podem ganhar acesso ao perfil por permissões padrão.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on candidate_feedback from %I', r);
      execute format('revoke all on function app.is_an_recruiter() from %I', r);
      execute format('revoke all on function app.can_view_candidate(uuid) from %I', r);
      execute format('revoke all on function app.can_view_document(uuid) from %I', r);
    end if;
  end loop;
end $$;
