-- =====================================================================
-- Pedido da Alpha Select (29/11/2026):
--  • participação arquivada: sai do quadro (inclusive o do cliente) e
--    fica no histórico; só a equipe Alpha arquiva ou reativa;
--  • a equipe Alpha que participa do processo pode remover uma
--    participação (antes, só o administrador);
--  • o cliente que pode decidir aprova direto do painel: a participação
--    vai para a etapa de aprovação na mesma alteração;
--  • cobrança ligada ao candidato aprovado, com garantia de 30 ou 45 dias.
-- =====================================================================

alter table applications
  add column archived_at timestamptz,
  add column archived_by uuid references users (id) on delete set null;
grant update (archived_at, archived_by) on applications to alpha_app;

create or replace function app.tg_applications_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  v_status process_status;
  v_is_app boolean := current_user = 'alpha_app';
  v_direct_approve boolean := false;
begin
  select status into v_status from processes where id = new.process_id;

  if tg_op = 'INSERT' then
    if v_status <> 'em_andamento' then
      raise exception 'Somente processos em andamento aceitam novos candidatos.' using errcode = 'AS409';
    end if;
    if v_is_app then
      new.stage_id := app.first_stage();
      new.decision := 'pendente';
      new.created_by := app.uid();
      new.archived_at := null;
      new.archived_by := null;
    end if;
    new.version := 1;
    if new.owner_id is not null and not app.valid_owner(new.process_id, new.owner_id) then
      raise exception 'O responsável precisa ter acesso ativo ao processo.' using errcode = 'AS422';
    end if;
    return new;
  end if;

  -- UPDATE
  if new.candidate_id <> old.candidate_id or new.process_id <> old.process_id then
    raise exception 'Candidato e processo da participação não podem ser alterados.' using errcode = 'AS422';
  end if;

  if v_status <> 'em_andamento' and v_is_app then
    raise exception 'Processo concluído ou arquivado não aceita alterações.' using errcode = 'AS409';
  end if;

  if v_is_app then
    -- Aprovação direta (painel do cliente): leva à etapa de aprovação junto com a decisão.
    v_direct_approve := new.stage_id <> old.stage_id and old.decision = 'pendente' and new.decision = 'aprovado'
      and exists (select 1 from stages where id = new.stage_id and is_approval and is_active)
      and app.member_perm(new.process_id, 'decide');

    if (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by)
       and not (app.is_alpha() and app.can_view_process(new.process_id)) then
      raise exception 'Somente a equipe Alpha Select arquiva participações.' using errcode = 'AS403';
    end if;
    if (new.share_email, new.share_phone, new.share_salary, new.shared_summary)
       is distinct from (old.share_email, old.share_phone, old.share_salary, old.shared_summary)
       and not (app.is_alpha() and app.can_view_process(new.process_id)) then
      raise exception 'Sem permissão para alterar o compartilhamento.' using errcode = 'AS403';
    end if;
    if new.stage_id <> old.stage_id and not v_direct_approve and not app.member_perm(new.process_id, 'move') then
      raise exception 'Sem permissão para alterar a etapa.' using errcode = 'AS403';
    end if;
    if new.decision <> old.decision and not app.member_perm(new.process_id, 'decide') then
      raise exception 'Sem permissão para registrar decisão.' using errcode = 'AS403';
    end if;
    if new.owner_id is distinct from old.owner_id
       and not (app.is_admin()
                or (app.is_alpha() and app.is_member(new.process_id))
                or app.member_perm(new.process_id, 'move')) then
      raise exception 'Sem permissão para alterar o responsável.' using errcode = 'AS403';
    end if;
  end if;

  if new.stage_id <> old.stage_id then
    if new.decision <> 'pendente' and not v_direct_approve then
      raise exception 'Reabra a decisão (pendente) antes de mover o candidato de etapa.' using errcode = 'AS409';
    end if;
    if not exists (select 1 from stages where id = new.stage_id and is_active) then
      raise exception 'Etapa desativada.' using errcode = 'AS422';
    end if;
    if abs(app.stage_rank(new.stage_id) - app.stage_rank(old.stage_id)) <> 1
       and exists (select 1 from stages where id = old.stage_id and is_active)
       and not (app.is_admin() or not v_is_app or v_direct_approve) then
      raise exception 'Movimentação permitida apenas para a etapa anterior ou seguinte.' using errcode = 'AS422';
    end if;
    new.stage_changed_at := now();
  end if;

  if new.decision = 'aprovado' and new.decision <> old.decision
     and not exists (select 1 from stages where id = new.stage_id and is_approval) then
    raise exception 'A aprovação só pode ser registrada na etapa de aprovação.' using errcode = 'AS422';
  end if;

  if new.owner_id is distinct from old.owner_id and new.owner_id is not null
     and not app.valid_owner(new.process_id, new.owner_id) then
    raise exception 'O responsável precisa ter acesso ativo ao processo.' using errcode = 'AS422';
  end if;

  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

-- Remover participação: administrador ou equipe Alpha que participa do processo.
alter policy applications_delete on applications
  using (app.is_admin() or (app.is_alpha() and app.is_member(process_id)));

-- Cobrança do candidato aprovado, com garantia.
alter table charges
  add column application_id  uuid references applications (id) on delete set null,
  add column guarantee_days  smallint check (guarantee_days in (30, 45)),
  add column guarantee_start date,
  add constraint charges_guarantee_check check ((guarantee_days is null) = (guarantee_start is null));
create index charges_application_idx on charges (application_id) where application_id is not null;
grant update (application_id, guarantee_days, guarantee_start) on charges to alpha_app;
