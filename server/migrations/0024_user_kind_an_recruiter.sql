-- Adiciona o perfil de recrutador externo da Alpha Select.
-- O enum é alterado isoladamente: PostgreSQL não permite usar um novo valor
-- de enum antes do COMMIT da transação que o adiciona.
alter type user_kind add value if not exists 'an_recruiter';
