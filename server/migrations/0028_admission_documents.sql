-- =====================================================================
-- Pedido da Alpha Select (jan/2027): documentos da admissão anexados pelo
-- próprio candidato aprovado, pelo link de admissão (área "Meus dados").
-- Cada arquivo indica o item da lista (RG, CPF, carteira de trabalho...).
-- Os arquivos seguem liberados ao cliente na participação aprovada.
-- =====================================================================

alter table documents add column if not exists admission_item text
  check (admission_item in (
    'cpf', 'rg', 'ctps', 'titulo_eleitor', 'reservista', 'cnh', 'pis', 'foto', 'aso',
    'comprovante_residencia', 'certidao_civil', 'certidao_filhos', 'escolaridade', 'dados_bancarios'
  ));

create index if not exists documents_admission_idx on documents (candidate_id) where admission_item is not null;
