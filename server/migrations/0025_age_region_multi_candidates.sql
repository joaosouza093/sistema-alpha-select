-- =====================================================================
-- Pedidos da Alpha Select (dez/2026):
--  • idade e região (cidade/UF) do candidato na ficha da participação,
--    inclusive para o cliente (visão rápida);
--  • uma cobrança pode ser de mais de um candidato aprovado;
--  • a equipe Alpha que participa do processo arquiva o processo
--    (documento de 29/11, item 01);
--  • participações já enviadas antes da regra automática passam a
--    mostrar telefone, e-mail, pretensão e arquivos (item 03).
-- =====================================================================

-- Idade e região: novas colunas no fim da visão (as anteriores não mudam).
create or replace view shared_application_candidates with (security_barrier = true) as
select
  a.id          as application_id,
  a.process_id,
  case when app.is_alpha() then a.candidate_id end as candidate_id,
  c.full_name,
  case when app.is_alpha() or a.share_email  then c.email::text end as email,
  case when app.is_alpha() or a.share_phone  then c.phone end as phone,
  case when app.is_alpha() or a.share_salary then c.salary_expectation end as salary_expectation,
  date_part('year', age((now() at time zone 'America/Sao_Paulo')::date, c.birth_date))::int as age,
  c.city,
  c.state
from applications a
join candidates c on c.id = a.candidate_id
where app.can_view_process(a.process_id) and (app.is_alpha() or a.sent_at is not null);

-- Cobrança de um ou mais candidatos aprovados.
create table charge_candidates (
  charge_id       uuid not null references charges (id) on delete cascade,
  application_id  uuid not null references applications (id) on delete cascade,
  primary key (charge_id, application_id)
);
create index charge_candidates_application_idx on charge_candidates (application_id);
insert into charge_candidates (charge_id, application_id)
  select id, application_id from charges where application_id is not null;
alter table charges drop column application_id;

alter table charge_candidates enable row level security;
create policy charge_candidates_read on charge_candidates for select to alpha_app
  using (exists (select 1 from charges c where c.id = charge_id));
create policy charge_candidates_insert on charge_candidates for insert to alpha_app with check (app.is_admin());
create policy charge_candidates_delete on charge_candidates for delete to alpha_app using (app.is_admin());
grant select, insert, delete on charge_candidates to alpha_app;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on charge_candidates from %I', r);
    end if;
  end loop;
end $$;

-- Equipe Alpha do processo também altera a situação (arquivar/reativar).
alter policy processes_update on processes
  using (app.is_admin() or (app.is_alpha() and app.is_member(id)))
  with check (app.is_admin() or (app.is_alpha() and app.is_member(id)));

-- Participações já com o cliente: mesma regra das novas inclusões.
update applications set share_email = true, share_phone = true, share_salary = true
 where sent_at is not null and archived_at is null
   and not (share_email and share_phone and share_salary);
insert into application_documents (application_id, document_id, candidate_id, shared_with_client)
select a.id, d.id, d.candidate_id, true
  from applications a join documents d on d.candidate_id = a.candidate_id
 where a.sent_at is not null and a.archived_at is null
on conflict (application_id, document_id) do update set shared_with_client = true;
