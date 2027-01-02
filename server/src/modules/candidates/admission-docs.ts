import { admissionEligibleSql, type Q } from './admission.js';

/** Itens da lista de documentos da admissão (mesma ordem da lista enviada pela Alpha Select). */
export const ADMISSION_ITEMS = [
  'cpf', 'rg', 'ctps', 'titulo_eleitor', 'reservista', 'cnh', 'pis', 'foto', 'aso',
  'comprovante_residencia', 'certidao_civil', 'certidao_filhos', 'escolaridade', 'dados_bancarios',
] as const;
export type AdmissionItem = (typeof ADMISSION_ITEMS)[number];

/** Formatos aceitos nos documentos da admissão: PDF ou foto. */
export const ADMISSION_DOC_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'];
/** Limites por item (frente, verso, páginas) e por candidato. */
export const ADMISSION_FILES_PER_ITEM = 6;
export const ADMISSION_FILES_TOTAL = 60;

/** Participação aprovada mais recente entre os cadastros do mesmo e-mail. */
export async function approvedApplication(db: Q, ids: string[]) {
  const r = await db.query<{ id: string; candidate_id: string }>(
    `select a.id, a.candidate_id from applications a where a.candidate_id = any($1::uuid[]) and ${admissionEligibleSql}
      order by a.updated_at desc limit 1`,
    [ids],
  );
  return r.rows[0] ?? null;
}
