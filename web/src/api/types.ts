export type UserKind = 'alpha_admin' | 'alpha_staff' | 'client_user' | 'client_manager';
export type ProcessStatus = 'em_andamento' | 'concluido' | 'arquivado';
export type Decision = 'pendente' | 'aprovado' | 'reprovado' | 'desistiu';
export type Visibility = 'internal' | 'shared';

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  kind: UserKind;
  companyId: string | null;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Stage {
  id: number;
  key: string;
  name: string;
  position: number;
  isActive?: boolean;
  isApproval?: boolean;
}

export interface Company {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  processCount?: number;
  activeUsers?: number;
  cnpj?: string | null;
  billingEmail?: string | null;
  billingWhatsapp?: string | null;
}

export interface UserRow {
  id: string;
  email: string;
  fullName: string;
  kind: UserKind;
  companyId: string | null;
  companyName: string | null;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  accessStatus: 'senha_definida' | 'convite_pendente' | 'sem_convite_valido' | null;
  mfaEnabled: boolean | null;
}

export interface Permissions {
  isMember: boolean;
  canManage: boolean;
  canAddCandidates: boolean;
  canMoveStage: boolean;
  canDecide: boolean;
  canComment: boolean;
  canSeeInternal: boolean;
}

export interface Process {
  id: string;
  companyId: string;
  companyName: string;
  title: string;
  description: string | null;
  status: ProcessStatus;
  publication?: Publication;
  publicSlug?: string | null;
  slaDays?: number;
  evaluationCriteria?: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
  permissions: Permissions;
}

export interface ProcessRow {
  id: string;
  title: string;
  status: ProcessStatus;
  publication?: Publication;
  companyId: string;
  companyName: string;
  updatedAt: string;
  candidateCount: number;
  openCount: number;
}

export interface Member {
  userId: string;
  fullName: string;
  kind: UserKind;
  isActive: boolean;
  canMoveStage: boolean;
  canDecide: boolean;
  canComment: boolean;
}

export interface BoardCard {
  id: string;
  stageId: number;
  decision: Decision;
  version: number;
  stageChangedAt: string;
  ownerId: string | null;
  ownerName: string | null;
  candidateName: string;
  candidateAge?: number | null;
  candidateCity?: string | null;
  candidateState?: string | null;
  documentCount: number;
  commentCount: number;
  source?: 'interno' | 'portal';
  screeningFailed?: boolean | null;
  decisionReason?: Reason | null;
  sentAt?: string | null;
  triageStatus?: TriageStatus | null;
  score?: number | null;
  slaOverdue?: boolean;
}

export interface Funnel {
  total: number;
  emTriagem: number;
  aprovadosInternos: number;
  enviados: number;
  aprovados: number;
}

export interface Board {
  funnel?: Funnel;
  process: Process;
  stages: Stage[];
  cards: BoardCard[];
}

export interface CandidateRow {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  updatedAt: string;
  applicationCount: number;
  documentCount: number;
  city?: string | null;
  state?: string | null;
  desiredRole?: string | null;
  tags?: string[];
}

export interface DocumentRow {
  id: string;
  kind: 'curriculo' | 'documento' | 'antecedentes_criminais' | 'processos' | 'outro';
  /** Item da lista de documentos da admissão (RG, CPF...), quando for um deles. */
  admissionItem?: import('../lib/format').AdmissionItem | null;
  name: string;
  mimeType: string;
  size: number;
  createdAt: string;
  uploadedByName: string | null;
  uploadedBy?: string | null;
  sharedWithClient?: boolean;
}

export interface CandidateApplication {
  id: string;
  processId: string;
  processTitle: string;
  companyName: string;
  processStatus: ProcessStatus;
  stageId: number;
  decision: Decision;
  ownerName: string | null;
  updatedAt: string;
  version: number;
  archivedAt: string | null;
  sentAt: string | null;
}

export interface Candidate {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  salaryExpectation: number | null;
  notes: string | null;
  version: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdByName: string | null;
  source?: 'interno' | 'portal' | 'importacao';
  city?: string | null;
  emailOptOutAt?: string | null;
  consentAt?: string | null;
  whatsappOptInAt?: string | null;
  birthDate?: string | null;
  cpf?: string | null;
  addressStreet?: string | null;
  addressNumber?: string | null;
  addressComplement?: string | null;
  addressDistrict?: string | null;
  state?: string | null;
  postalCode?: string | null;
  desiredRole?: string | null;
  linkedinUrl?: string | null;
  educationLevel?: keyof typeof import('../lib/format').educationLabel | null;
  course?: string | null;
  institution?: string | null;
  educationStatus?: keyof typeof import('../lib/format').educationStatusLabel | null;
  tags?: string[];
  applications: CandidateApplication[];
  documents: DocumentRow[];
}

export interface Application {
  id: string;
  stageId: number;
  stageName: string;
  decision: Decision;
  version: number;
  ownerId: string | null;
  ownerName: string | null;
  stageChangedAt: string;
  createdAt: string;
  updatedAt: string;
  sharedSummary: string | null;
  source?: 'interno' | 'portal';
  decisionReason?: Reason | null;
  sentAt?: string | null;
  archivedAt?: string | null;
  shareEmail?: boolean;
  sharePhone?: boolean;
  shareSalary?: boolean;
  candidateId: string | null;
  candidateName: string;
  candidateEmail: string | null;
  candidatePhone: string | null;
  candidateSalary: number | null;
  candidateAge?: number | null;
  candidateCity?: string | null;
  candidateState?: string | null;
  process: Omit<Process, 'permissions'>;
  permissions: Permissions;
}

export interface Comment {
  id: string;
  visibility: Visibility;
  body: string;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
  authorId: string | null;
  authorName: string | null;
}

export interface HistoryItem {
  id: number;
  event: 'created' | 'changed';
  fromStageId: number | null;
  toStageId: number | null;
  fromDecision: Decision | null;
  toDecision: Decision | null;
  fromOwnerId: string | null;
  toOwnerId: string | null;
  fromOwnerName: string | null;
  toOwnerName: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface Dashboard {
  totals: { activeProcesses: number; candidates: number; openApplications: number };
  leads?: { inTriage: number; sentLast30: number; overdue: number };
  awaiting?: { id: string; candidateName: string; processTitle: string; stageName: string; stageChangedAt: string; overdue: boolean }[];
  byProcess?: { id: string; title: string; companyName: string; sent: number; pending: number; approved: number; rejected: number; avgResponseDays: number | null }[];
  byStage: { stageId: number; name: string; count: number }[];
  myPending: { id: string; candidateName: string; processTitle: string; stageName: string; stageChangedAt: string }[];
  recent: {
    id: number;
    applicationId: string;
    event: 'created' | 'changed';
    createdAt: string;
    fromStage: string | null;
    toStage: string | null;
    fromDecision: Decision | null;
    toDecision: Decision | null;
    candidateName: string;
    processTitle: string;
    actorName: string | null;
  }[];
}

export interface AuditRow {
  id: number;
  occurredAt: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: Record<string, unknown>;
  ip: string | null;
  actorName: string | null;
  companyName: string | null;
}

export interface SignupRow {
  id: string;
  companyName: string;
  cnpj: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  status: 'pendente' | 'aprovado' | 'recusado';
  emailVerifiedAt: string | null;
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  companyId: string | null;
  decidedByName: string | null;
  matchingCompanyId: string | null;
}

export type ChargeSituacao = 'pendente' | 'vencida' | 'pago' | 'cancelado';
export type NoticeKind = 'criada' | 'lembrete' | 'vencimento' | 'atraso' | 'pagamento' | 'manual';

export interface ChargeRow {
  id: string;
  companyId: string;
  companyName: string;
  description: string;
  amountCents: number;
  dueDate: string;
  billingEmail: string;
  paymentLink: string | null;
  status: 'pendente' | 'pago' | 'cancelado';
  situacao: ChargeSituacao;
  paidAt: string | null;
  paidNote: string | null;
  canceledAt: string | null;
  remindersPaused: boolean;
  recurrence: 'nenhuma' | 'mensal';
  seriesIndex: number;
  createdAt: string;
  version: number;
  lastNotice: { kind: NoticeKind; sentAt: string; ok: boolean } | null;
  gatewayId: string | null;
  gatewayStatus: string | null;
  gatewayError: string | null;
  gatewayPending: boolean;
  paidVia: 'manual' | 'asaas' | null;
  files: BillingFile[];
  /** Candidatos aprovados e garantia (pedidos de 29/11 e dez/2026). */
  candidates?: { applicationId: string; candidateName: string; processTitle: string }[];
  guaranteeDays?: 30 | 45 | null;
  guaranteeStart?: string | null;
  guaranteeEnd?: string | null;
}

export interface ChargeDetail extends ChargeRow {
  notices: { id: string; kind: NoticeKind; sentTo: string; ok: boolean; error: string | null; sentAt: string; channel: 'email' | 'whatsapp' }[];
}

export interface BillingSummary {
  openCents: number;
  openCount: number;
  overdueCents: number;
  overdueCount: number;
  paidMonthCents: number;
  paidMonthCount: number;
  emailEnabled: boolean;
  autoEmail: boolean;
  today: string;
}

export interface BillingSettings {
  autoEmail: boolean;
  pixKey: string | null;
  beneficiary: string | null;
  instructions: string | null;
  reminderDaysBefore: number;
  overdueEveryDays: number;
  overdueMaxReminders: number;
  emailEnabled: boolean;
  gatewayEnabled: boolean;
  whatsappEnabled: boolean;
  whatsappTemplates: Partial<Record<NoticeKind, string>>;
  whatsappConfigured: boolean;
  asaas: { configured: boolean; environment: 'sandbox' | 'producao' | null; webhookConfigured: boolean; webhookUrl: string };
}

export type Publication = 'rascunho' | 'publicada' | 'pausada' | 'encerrada';
export type WorkModel = 'presencial' | 'hibrido' | 'remoto';
export type EmploymentType = 'clt' | 'pj' | 'estagio' | 'temporario' | 'outro';

export interface ScreeningQuestion {
  id?: string;
  text: string;
  type?: 'sim_nao' | 'texto';
  eliminatory: boolean;
  expected: 'sim' | 'nao';
}

export interface JobConfig {
  jobLocation: string | null;
  workModel: WorkModel | null;
  employmentType: EmploymentType | null;
  requirements: string | null;
  benefits: string | null;
  salaryMinCents: number | null;
  salaryMaxCents: number | null;
  showCompany: boolean;
  publication: Publication;
  publicSlug: string | null;
  publishedAt: string | null;
  screeningQuestions: ScreeningQuestion[];
  version: number;
  status: ProcessStatus;
}

export interface PublicJob {
  slug: string;
  title: string;
  location: string | null;
  workModel: WorkModel | null;
  employmentType: EmploymentType | null;
  publishedAt: string | null;
  companyName: string | null;
  salaryMinCents: number | null;
  salaryMaxCents: number | null;
}

export interface PublicJobDetail extends PublicJob {
  description: string | null;
  requirements: string | null;
  benefits: string | null;
  questions: { id: string; text: string; type?: 'sim_nao' | 'texto' }[];
}

export interface Intake {
  answers: { id: string; text: string; type?: 'sim_nao' | 'texto'; eliminatory: boolean; expected: 'sim' | 'nao'; answer: string }[];
  screeningFailed: boolean;
  createdAt: string;
}

export type TriageStatus = 'em_triagem' | 'aprovado_interno' | 'reprovado_interno';
export type Reason =
  | 'perfil_tecnico' | 'experiencia' | 'pretensao_salarial' | 'localizacao' | 'disponibilidade'
  | 'comportamental' | 'sem_retorno' | 'vaga_cancelada' | 'desistencia_candidato' | 'outro';

export interface Evaluation {
  triageStatus: TriageStatus;
  ratings: { criterion: string; score: number }[];
  score: number | null;
  reason: Reason | null;
  notes: string | null;
  version: number;
  updatedAt: string;
  evaluatedByName: string | null;
}

export interface Interview {
  id: string;
  scheduledAt: string;
  mode: 'presencial' | 'online' | 'telefone';
  location: string | null;
  notes: string | null;
  status: 'agendada' | 'realizada' | 'cancelada';
  version: number;
  createdByName: string | null;
  createdAt: string;
}

export interface MessageTemplate {
  key: 'candidatura_recebida' | 'perfil_enviado' | 'entrevista_agendada' | 'reprovacao';
  enabled: boolean;
  subject: string;
  body: string;
  updatedAt: string;
  waEnabled: boolean;
  waTemplate: string | null;
  waLanguage: string;
  /** Variáveis na ordem dos parâmetros {{1}}, {{2}}… do modelo na Meta. */
  waParams: string[];
}

export interface MessageLogRow {
  id: string;
  templateKey: MessageTemplate['key'];
  candidateId: string;
  candidateName: string;
  to: string;
  subject: string;
  ok: boolean;
  error: string | null;
  sentAt: string;
  channel: 'email' | 'whatsapp';
  deliveryStatus: 'enviada' | 'entregue' | 'lida' | 'falhou' | null;
}

export interface ReportMetrics {
  applications: number;
  screened: number;
  approvedInternal: number;
  rejectedInternal: number;
  sent: number;
  awaitingFeedback: number;
  hired: number;
  rejectedClient: number;
  avgDaysToSend: number | null;
  avgResponseDays: number | null;
}

export type ReasonKey = keyof typeof import('../lib/format').reasonLabel;

export interface Report {
  filters: { from: string; to: string; companyId?: string; processId?: string };
  summary: ReportMetrics;
  byCompany: (ReportMetrics & { id: string; name: string })[];
  byProcess: (ReportMetrics & { id: string; name: string; companyName: string })[];
  bySource: (ReportMetrics & { id: 'interno' | 'portal' })[];
  byMonth: (ReportMetrics & { id: string })[];
  byRecruiter: { id: string; name: string; screened: number; sent: number; hired: number; avgDaysToSend: number | null }[];
  triageReasons: { reason: ReasonKey; count: number }[];
  clientReasons: { reason: ReasonKey; count: number }[];
  messages: null | {
    byTemplate: { id: string; channel: 'email' | 'whatsapp'; total: number; delivered: number; failed: number }[];
    optOuts: number;
  };
  finance: null | {
    byCompany: { id: string; name: string; billedCents: number; paidCents: number; overdueCents: number; openCents: number; avgPayDelayDays: number | null }[];
    totals: { billedCents: number; paidCents: number; overdueCents: number; openCents: number; complianceRate: number | null };
  };
}

export type BillingFileKind = 'boleto' | 'nota_fiscal' | 'contrato';
export interface BillingFile {
  id: string;
  kind: BillingFileKind;
  name: string;
  size: number;
  createdAt: string;
}

export type ContractModality = 'mensalidade' | 'pacote' | 'sucesso' | 'outro';
export type ContractStatus = 'ativo' | 'suspenso' | 'encerrado';
export interface Contract {
  id: string;
  companyId: string;
  companyName?: string;
  plan: string;
  modality: ContractModality;
  amountCents: number | null;
  startDate: string;
  endDate: string | null;
  status: ContractStatus;
  ownerId?: string | null;
  ownerName?: string | null;
  notes?: string | null;
  version?: number;
  file: BillingFile | null;
}

export interface ClientCharge {
  id: string;
  description: string;
  amountCents: number;
  dueDate: string;
  paymentLink: string | null;
  paidAt: string | null;
  situacao: ChargeSituacao;
  files: BillingFile[];
  /** Candidatos aprovados e garantia (pedidos de 29/11 e dez/2026). */
  candidates?: { applicationId: string; candidateName: string; processTitle: string }[];
  guaranteeDays?: 30 | 45 | null;
  guaranteeStart?: string | null;
  guaranteeEnd?: string | null;
}

export interface ClientFinance {
  summary: { openCents: number; openCount: number; overdueCents: number; overdueCount: number };
  charges: ClientCharge[];
  contracts: Contract[];
  today: string;
}

export interface CompanyOverview {
  company: Company;
  users: { id: string; fullName: string; email: string; kind: string; isActive: boolean; lastLoginAt: string | null }[];
  processes: { id: string; title: string; status: 'em_andamento' | 'concluido' | 'arquivado'; createdAt: string; candidates: number; leads: number }[];
  pipeline: { openProcesses: number; doneProcesses: number; candidates: number; approved: number };
  leads: { total: number; lastSentAt: string | null; last30: number };
  messages: { total: number; lastSentAt: string | null };
  finance: { openCents: number; overdueCents: number; overdueCount: number; paidCents: number };
  charges: ClientCharge[];
  contracts: Contract[];
  activity: { action: string; occurredAt: string; actorName: string | null }[];
  today: string;
}

export interface AdmissionData {
  fullName: string;
  birthDate: string;
  sex: 'feminino' | 'masculino' | 'outro' | 'nao_informado';
  maritalStatus: 'solteiro' | 'casado' | 'uniao_estavel' | 'divorciado' | 'separado' | 'viuvo';
  nationality: string;
  birthplaceCity: string;
  birthplaceState: string;
  cpf: string;
  rg: string;
  rgIssuer: string;
  rgState: string;
  rgIssueDate: string;
  address: string;
  mobilePhone: string;
  motherName: string;
  fatherName: string | null;
  consentAt: string;
  submittedAt: string;
  updatedAt: string;
}
