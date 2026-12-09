-- =====================================================================
-- Pedido da Alpha Select (dez/2026), cadastro interno simplificado:
--  • CPF no cadastro do candidato (opcional, validado no servidor);
--  • endereço completo numa linha só (address_street com até 300).
-- =====================================================================

alter table candidates add column cpf text check (cpf ~ '^[0-9]{11}$');
alter table candidates drop constraint if exists candidates_address_street_check;
alter table candidates add constraint candidates_address_street_check check (char_length(address_street) <= 300);
grant update (cpf) on candidates to alpha_app;
