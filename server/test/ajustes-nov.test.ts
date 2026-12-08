import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Agent, PDF, addMember, bootstrapAdmin, createApplication, createCandidate, createCompany, createProcess, inviteUser, json,
  setupApp, upload, uniq, type TestCtx,
} from './helpers.js';

// Pedido da Alpha Select de 29/11/2026 (arquivar/excluir, compartilhamento automático,
// cobrança do aprovado com garantia, painel do cliente e auditoria).

let ctx: TestCtx;
let admin: Agent;

beforeAll(async () => {
  ctx = await setupApp();
  admin = (await bootstrapAdmin(ctx)).agent;
});
afterAll(async () => {
  await ctx.close();
});

async function scenario() {
  const companyId = await createCompany(admin);
  const processId = await createProcess(admin, companyId, uniq('Vaga'));
  const staff = await inviteUser(ctx, admin, 'alpha_staff');
  const client = await inviteUser(ctx, admin, 'client_user', companyId);
  await addMember(admin, processId, staff.id, { canMoveStage: true });
  await addMember(admin, processId, client.id, { canDecide: true });
  return { companyId, processId, staff, client };
}
const version = async (id: string) => json(await admin.get(`/api/applications/${id}`)).version as number;

describe('01 processos: arquivar e excluir', () => {
  it('arquivados saem da lista padrão e aparecem no filtro; excluir leva as participações e mantém o candidato', async () => {
    const { processId } = await scenario();
    const cand = await createCandidate(admin);
    await createApplication(admin, cand, processId);
    const p = json(await admin.get(`/api/processes/${processId}`));
    expect((await admin.patch(`/api/processes/${processId}`, { expectedVersion: p.version, status: 'arquivado' })).statusCode).toBe(200);
    const ids = async (qs = '') => json(await admin.get(`/api/processes?pageSize=100${qs}`)).items.map((i: any) => i.id);
    expect(await ids()).not.toContain(processId);
    expect(await ids('&status=arquivado')).toContain(processId);

    // Equipe Alpha fora do processo não exclui (a que participa, sim: ver teste de dezembro).
    const outsider = await inviteUser(ctx, admin, 'alpha_staff');
    expect((await outsider.agent.delete(`/api/processes/${processId}`)).statusCode).not.toBe(200);
    const del = await admin.delete(`/api/processes/${processId}`);
    expect(del.statusCode).toBe(200);
    expect(json(del).applications).toBe(1);
    expect((await admin.get(`/api/processes/${processId}`)).statusCode).toBe(404);
    // O cadastro do candidato continua.
    expect((await admin.get(`/api/candidates/${cand}`)).statusCode).toBe(200);
  });
});

describe('02/04 participação: arquivar, remover e substituir', () => {
  it('arquivar tira do quadro do cliente e mantém o histórico; o cliente não arquiva', async () => {
    const { processId, client } = await scenario();
    const app = await createApplication(admin, await createCandidate(admin), processId);
    const board = async (a: Agent) => json(await a.get(`/api/processes/${processId}/board`)).cards.map((c: any) => c.id);
    expect(await board(client.agent)).toEqual([app]);
    expect((await client.agent.post(`/api/applications/${app}/archive`, { archived: true, expectedVersion: await version(app) })).statusCode).toBe(403);
    expect((await admin.post(`/api/applications/${app}/archive`, { archived: true, expectedVersion: await version(app) })).statusCode).toBe(200);
    expect(await board(client.agent)).toEqual([]);
    expect(json(await client.agent.get('/api/dashboard')).awaiting ?? []).toEqual([]);
    expect(json(await admin.get(`/api/applications/${app}`)).archivedAt).toBeTruthy();
    expect((await admin.get(`/api/applications/${app}/history`)).statusCode).toBe(200);
    expect((await admin.post(`/api/applications/${app}/archive`, { archived: false, expectedVersion: await version(app) })).statusCode).toBe(200);
    expect(await board(client.agent)).toEqual([app]);
  });

  it('remover apaga só a participação: cadastro e outras vagas ficam; fora do processo não remove', async () => {
    const { companyId, processId, staff } = await scenario();
    const other = await createProcess(admin, companyId);
    const cand = await createCandidate(admin);
    const app = await createApplication(admin, cand, processId);
    const app2 = await createApplication(admin, cand, other);
    const outsider = await inviteUser(ctx, admin, 'alpha_staff');
    expect((await outsider.agent.delete(`/api/applications/${app}`)).statusCode).not.toBe(200);
    expect((await staff.agent.delete(`/api/applications/${app}`)).statusCode).toBe(200);
    expect((await admin.get(`/api/applications/${app}`)).statusCode).toBe(404);
    expect((await admin.get(`/api/applications/${app2}`)).statusCode).toBe(200);
    expect((await admin.get(`/api/candidates/${cand}`)).statusCode).toBe(200);
  });

  it('substituir arquiva a participação e coloca outro candidato, já disponível ao cliente se o anterior estava', async () => {
    const { processId, staff, client } = await scenario();
    const app = await createApplication(admin, await createCandidate(admin), processId);
    const novo = await createCandidate(staff.agent, { fullName: 'Pessoa Substituta', email: `${uniq('sub')}@example.test`, phone: '11977776666' });
    const r = await staff.agent.post(`/api/applications/${app}/replace`, { candidateId: novo, expectedVersion: await version(app) });
    expect(r.statusCode).toBe(201);
    expect(json(r).releasedToClient).toBe(true);
    const cards = json(await client.agent.get(`/api/processes/${processId}/board`)).cards;
    expect(cards.map((c: any) => c.candidateName)).toEqual(['Pessoa Substituta']);
    expect(json(await admin.get(`/api/applications/${app}`)).archivedAt).toBeTruthy();
    const seen = json(await client.agent.get(`/api/applications/${json(r).id}`));
    expect(seen.candidatePhone).toBe('+5511977776666');
    // Mesmo candidato ou quem já participa: recusado.
    expect((await staff.agent.post(`/api/applications/${json(r).id}/replace`, { candidateId: novo, expectedVersion: await version(json(r).id) })).statusCode).toBe(422);
  });
});

describe('03 inclusão já disponível ao cliente', () => {
  it('libera telefone, e-mail, pretensão e arquivos; novo anexo vai junto; o cliente recebe aviso por e-mail', async () => {
    const { processId, staff, client } = await scenario();
    const cand = await createCandidate(staff.agent, { fullName: 'Ana Automática', email: `${uniq('auto')}@example.test`, phone: '11966665555', salaryExpectation: 4500 });
    const cv = json(await upload(admin, cand, 'cv.pdf', 'application/pdf', PDF)).id;
    const before = ctx.mailer.outbox.length;
    const r = await staff.agent.post('/api/applications', { candidateId: cand, processId, releaseToClient: true });
    expect(r.statusCode).toBe(201);
    expect(json(r).releasedToClient).toBe(true);
    const id = json(r).id;
    const seen = json(await client.agent.get(`/api/applications/${id}`));
    expect(seen).toMatchObject({ candidateName: 'Ana Automática', candidatePhone: '+5511966665555' });
    expect(seen.candidateEmail).toContain('@example.test');
    expect(Number(seen.candidateSalary)).toBe(4500);
    expect(json(await client.agent.get(`/api/applications/${id}/documents`)).items.map((d: any) => d.id)).toEqual([cv]);
    expect(ctx.mailer.outbox.slice(before).some((m) => m.to === client.email && /Novo candidato/.test(m.subject))).toBe(true);
    // Anexo enviado depois também fica disponível.
    const later = json(await upload(admin, cand, 'certificado.pdf', 'application/pdf', PDF)).id;
    expect((await client.agent.get(`/api/documents/${later}/content`)).statusCode).toBe(200);
  });

  it('sem marcar (ou sem permissão de mover etapas), a inclusão fica só na triagem (cliente não vê)', async () => {
    const { processId, staff, client } = await scenario();
    const r = await staff.agent.post('/api/applications', { candidateId: await createCandidate(staff.agent), processId });
    expect(json(r).releasedToClient).toBe(false);
    const semMover = await inviteUser(ctx, admin, 'alpha_staff');
    await addMember(admin, processId, semMover.id, { canMoveStage: false });
    const r2 = await semMover.agent.post('/api/applications', { candidateId: await createCandidate(semMover.agent), processId, releaseToClient: true });
    expect(r2.statusCode).toBe(201);
    expect(json(r2).releasedToClient).toBe(false);
    expect(json(await client.agent.get(`/api/processes/${processId}/board`)).cards).toEqual([]);
  });
});

describe('04 cobrança do candidato aprovado com garantia', () => {
  it('liga a cobrança ao aprovado, mostra o fim da garantia e aparece no Financeiro do cliente', async () => {
    const { companyId, processId, client } = await scenario();
    const app = await createApplication(admin, await createCandidate(admin, { fullName: 'Carla Aprovada' }), processId);
    const notApproved = await createApplication(admin, await createCandidate(admin), processId);
    expect((await client.agent.post(`/api/applications/${app}/decision`, { decision: 'aprovado', expectedVersion: await version(app) })).statusCode).toBe(200);
    await admin.patch(`/api/companies/${companyId}`, { billingEmail: `${uniq('fin')}@example.test` });

    const options = json(await admin.get(`/api/billing/approved-candidates?companyId=${companyId}`)).items;
    expect(options).toEqual([expect.objectContaining({ applicationId: app, candidateName: 'Carla Aprovada' })]);
    const base = { companyIds: [companyId], description: 'Recrutamento — Carla', amountCents: 300_000, dueDate: '2099-01-10' };
    expect((await admin.post('/api/billing/charges', { ...base, applicationIds: [notApproved] })).statusCode).toBe(422);
    expect((await admin.post('/api/billing/charges', { ...base, applicationIds: [app], guaranteeDays: 45 })).statusCode).toBe(422);
    expect((await admin.post('/api/billing/charges', { ...base, applicationIds: [app], guaranteeDays: 60, guaranteeStart: '2099-01-01' })).statusCode).toBe(422);
    const created = await admin.post('/api/billing/charges', { ...base, applicationIds: [app], guaranteeDays: 45, guaranteeStart: '2099-01-01' });
    expect(created.statusCode).toBe(201);
    const id = json(created).ids[0];
    expect(json(await admin.get(`/api/billing/charges/${id}`))).toMatchObject({
      candidates: [expect.objectContaining({ applicationId: app, candidateName: 'Carla Aprovada' })], guaranteeDays: 45,
      guaranteeStart: '2099-01-01', guaranteeEnd: '2099-02-15',
    });
    const v = json(await admin.get(`/api/billing/charges/${id}`)).version;
    expect((await admin.patch(`/api/billing/charges/${id}`, { expectedVersion: v, guaranteeDays: 30, guaranteeStart: '2099-01-05' })).statusCode).toBe(200);
    const fin = json(await client.agent.get('/api/client/finance')).charges.find((c: any) => c.id === id);
    expect(fin).toMatchObject({ candidates: [expect.objectContaining({ candidateName: 'Carla Aprovada' })], guaranteeDays: 30, guaranteeEnd: '2099-02-04' });
    expect(fin.candidates[0].processTitle).toBeTruthy();
  });
});

describe('06 auditoria só para o perfil interno', () => {
  it('cliente e equipe sem perfil de administrador não leem a auditoria', async () => {
    const { staff, client } = await scenario();
    expect((await client.agent.get('/api/audit')).statusCode).toBe(403);
    expect((await staff.agent.get('/api/audit')).statusCode).toBe(403);
    expect((await admin.get('/api/audit')).statusCode).toBe(200);
  });
});
