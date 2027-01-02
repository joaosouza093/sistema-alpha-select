import type { Decision, ProcessStatus, UserKind } from '../api/types';

const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export const fmtDateTime = (v: string | null | undefined) => (v ? dateTime.format(new Date(v)) : '—');
export const fmtDate = (v: string | null | undefined) => (v ? dateOnly.format(new Date(v)) : '—');
export const fmtMoney = (v: number | null | undefined) => (v === null || v === undefined ? '—' : brl.format(v));

export function fmtPhone(v: string | null | undefined) {
  if (!v) return '—';
  const m = v.match(/^\+55(\d{2})(\d{4,5})(\d{4})$/);
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : v;
}

export function fmtSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function daysSince(v: string) {
  const d = Math.floor((Date.now() - new Date(v).getTime()) / 86_400_000);
  return d <= 0 ? 'hoje' : d === 1 ? 'há 1 dia' : `há ${d} dias`;
}

export const kindLabel: Record<UserKind, string> = {
  alpha_admin: 'Administrador Alpha Select',
  alpha_staff: 'Equipe Alpha Select / RH Externo',
  client_user: 'Cliente / RH Interno',
  client_manager: 'Gestor / CEO',
};

export const statusLabel: Record<ProcessStatus, string> = {
  em_andamento: 'Em andamento',
  concluido: 'Concluído',
  arquivado: 'Arquivado',
};

export const decisionLabel: Record<Decision, string> = {
  pendente: 'Em avaliação',
  aprovado: 'Aprovado',
  reprovado: 'Não aprovado',
  desistiu: 'Desistiu',
};

export const docKindLabel = {
  curriculo: 'Currículo', documento: 'Documento', antecedentes_criminais: 'Antecedentes criminais', processos: 'Processos', outro: 'Outro',
} as const;

export const isAlphaKind = (k: UserKind | undefined) => k === 'alpha_admin' || k === 'alpha_staff';

export const fmtCents = (c: number | null | undefined) => (c === null || c === undefined ? '—' : brl.format(c / 100));

/** "1.500,00", "1500.5", "R$ 99" → centavos; null se inválido. */
export function parseMoneyToCents(v: string): number | null {
  let s = v.replace(/[R$\s]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** Data "AAAA-MM-DD" (sem fuso) → "dd/mm/aaaa". */
export const fmtDay = (iso: string | null | undefined) => (iso ? iso.split('-').reverse().join('/') : '—');

export function fmtCnpj(v: string | null | undefined) {
  if (!v || v.length !== 14) return v || '—';
  return `${v.slice(0, 2)}.${v.slice(2, 5)}.${v.slice(5, 8)}/${v.slice(8, 12)}-${v.slice(12)}`;
}

export const situacaoLabel = { pendente: 'A vencer', vencida: 'Vencida', pago: 'Paga', cancelado: 'Cancelada' } as const;
export const noticeLabel = {
  criada: 'Cobrança enviada',
  lembrete: 'Lembrete',
  vencimento: 'Aviso de vencimento',
  atraso: 'Aviso de atraso',
  pagamento: 'Recibo de pagamento',
  manual: 'Reenvio manual',
} as const;

export const workModelLabel = { presencial: 'Presencial', hibrido: 'Híbrido', remoto: 'Remoto' } as const;
export const employmentTypeLabel = { clt: 'CLT', pj: 'PJ', estagio: 'Estágio', temporario: 'Temporário', outro: 'Outro' } as const;
export const publicationLabel = { rascunho: 'Não publicada', publicada: 'Publicada', pausada: 'Pausada', encerrada: 'Encerrada' } as const;

export function fmtSalaryRange(min: number | null | undefined, max: number | null | undefined) {
  if (min == null && max == null) return null;
  if (min != null && max != null) return min === max ? fmtCents(min) : `${fmtCents(min)} a ${fmtCents(max)}`;
  return min != null ? `a partir de ${fmtCents(min)}` : `até ${fmtCents(max!)}`;
}

export const reasonLabel = {
  perfil_tecnico: 'Perfil técnico não atende',
  experiencia: 'Experiência insuficiente',
  pretensao_salarial: 'Pretensão salarial',
  localizacao: 'Localização',
  disponibilidade: 'Disponibilidade',
  comportamental: 'Perfil comportamental',
  sem_retorno: 'Candidato sem retorno',
  vaga_cancelada: 'Vaga cancelada/congelada',
  desistencia_candidato: 'Desistência do candidato',
  outro: 'Outro',
} as const;

export const triageLabel = { em_triagem: 'Em triagem', aprovado_interno: 'Aprovado na triagem', reprovado_interno: 'Reprovado na triagem' } as const;

export const fmtScore = (s: number | null | undefined) => (s == null ? null : s.toFixed(1).replace('.', ','));

export const interviewModeLabel = { presencial: 'Presencial', online: 'On-line', telefone: 'Telefone' } as const;
export const interviewStatusLabel = { agendada: 'Agendada', realizada: 'Realizada', cancelada: 'Cancelada' } as const;
export const templateLabel = {
  candidatura_recebida: 'Candidatura recebida (portal)',
  perfil_enviado: 'Perfil enviado ao cliente',
  entrevista_agendada: 'Entrevista agendada',
  reprovacao: 'Não aprovado',
  aviso_retencao: 'Aviso de exclusão (retenção)',
  comunicado: 'Comunicado',
  dados_admissao: 'Link dos dados para admissão',
} as const;

export const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'] as const;
export const educationLabel = {
  fundamental_incompleto: 'Fundamental incompleto',
  fundamental: 'Fundamental completo',
  medio_incompleto: 'Médio incompleto',
  medio: 'Médio completo',
  tecnico: 'Técnico',
  superior_incompleto: 'Superior incompleto',
  superior: 'Superior completo',
  pos_graduacao: 'Pós-graduação / MBA',
  mestrado: 'Mestrado',
  doutorado: 'Doutorado',
} as const;
export const educationStatusLabel = { concluido: 'Concluído', cursando: 'Cursando', trancado: 'Trancado', incompleto: 'Incompleto' } as const;
export const fmtCep = (v: string | null | undefined) => (v && /^\d{8}$/.test(v) ? `${v.slice(0, 5)}-${v.slice(5)}` : v || '—');

export const modalityLabel = { mensalidade: 'Mensalidade', pacote: 'Pacote de vagas', sucesso: 'Taxa de sucesso', outro: 'Outro' } as const;
export const contractStatusLabel = { ativo: 'Ativo', suspenso: 'Suspenso', encerrado: 'Encerrado' } as const;
export const contractStatusBadge = { ativo: 'badge-success', suspenso: 'badge-warning', encerrado: '' } as const;

export const sexLabel = { feminino: 'Feminino', masculino: 'Masculino', outro: 'Outro', nao_informado: 'Prefiro não informar' } as const;
export const maritalLabel = {
  solteiro: 'Solteiro(a)', casado: 'Casado(a)', uniao_estavel: 'União estável', divorciado: 'Divorciado(a)', separado: 'Separado(a)', viuvo: 'Viúvo(a)',
} as const;
export const fmtCpf = (v: string | null | undefined) => (v && /^\d{11}$/.test(v) ? `${v.slice(0, 3)}.${v.slice(3, 6)}.${v.slice(6, 9)}-${v.slice(9)}` : v || '—');

/** Documentos da admissão (lista enviada pela Alpha Select). `optional`: só se a pessoa tiver. */
export const admissionItems = [
  { key: 'cpf', label: 'CPF' },
  { key: 'rg', label: 'RG', hint: 'Frente e verso' },
  { key: 'ctps', label: 'Carteira de trabalho', hint: 'Páginas da foto e da qualificação civil (frente e verso). Se tiver só a carteira digital, pode pular.', optional: true },
  { key: 'titulo_eleitor', label: 'Título de eleitor' },
  { key: 'reservista', label: 'Certificado de reservista', hint: 'Homens', optional: true },
  { key: 'cnh', label: 'CNH (atualizada)', optional: true },
  { key: 'pis', label: 'PIS / Cartão Cidadão' },
  { key: 'foto', label: 'Foto 3x4 recente' },
  { key: 'aso', label: 'Atestado de saúde ocupacional (ASO)', hint: 'Exame admissional' },
  { key: 'comprovante_residencia', label: 'Comprovante de residência' },
  { key: 'certidao_civil', label: 'Certidão de nascimento ou casamento' },
  { key: 'certidao_filhos', label: 'Certidão de nascimento dos filhos menores de 21 anos', hint: 'Se tiver filhos', optional: true },
  { key: 'escolaridade', label: 'Diploma ou comprovante de escolaridade', hint: 'Frente e verso' },
  { key: 'dados_bancarios', label: 'Dados bancários', hint: 'Foto do cartão ou print com banco, agência e conta' },
] as const satisfies readonly { key: string; label: string; hint?: string; optional?: boolean }[];

export type AdmissionItem = (typeof admissionItems)[number]['key'];
export const admissionItemLabel = Object.fromEntries(admissionItems.map((i) => [i.key, i.label])) as Record<AdmissionItem, string>;

/** Tipo exibido na lista de arquivos: item da admissão ou tipo do documento. */
export function docTypeLabel(d: { kind: keyof typeof docKindLabel; admissionItem?: AdmissionItem | null }) {
  return d.admissionItem ? `Admissão · ${admissionItemLabel[d.admissionItem]}` : docKindLabel[d.kind];
}
