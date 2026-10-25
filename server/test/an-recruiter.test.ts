import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Agent,
  PDF,
  addMember,
  bootstrapAdmin,
  createApplication,
  createCandidate,
  createCompany,
  createProcess,
  inviteUser,
  json,
  multipartBody,
  setupApp,
  upload,
  uniq,
  type TestCtx,
} from './helpers.js';

let ctx: TestCtx;
let admin: Agent;
let staff: { agent: Agent; id: string };
let an: { agent: Agent; id: string };
let otherAn: { agent: Agent; id: string };
let client: { agent: Agent; id: string };
let secretCompanyId: string;
let secretProcessId: string;
let alphaCandidateId: string;
let anCandidateId: string;
let anApplicationId: string;
let criminalDocumentId: string;

beforeAll(async () => {
  ctx = await setupApp();
  const root = await bootstrapAdmin(ctx);
  admin = root.agent;
  staff = await inviteUser(ctx, admin, 'alpha_staff');
  an = await inviteUser(ctx, admin, 'an_recruiter');
  otherAn = await inviteUser(ctx, admin, 'an_recruiter');
  secretCompanyId = await createCompany(admin, 'CLIENTE-PRIVADO-NAO-VAZAR');
  secretProcessId = await createProcess(admin, secretCompanyId, 'PROCESSO-INTERNO-NAO-VAZAR');
  client = await inviteUser(ctx, admin, 'client_user', secretCompanyId);
  await addMember(admin, secretProcessId, client.id);
  alphaCandidateId = await createCandidate(admin, { fullName: 'CANDIDATO-ALPHA-NAO-VAZAR' });
  await createApplication(admin, alphaCandidateId, secretProcessId, undefined, { sent: false });
});

afterAll(async () => {
  await ctx.close();
});

async function createAnCandidate(agent = an.agent) {
  const email = `${uniq('recrutador-an')}@example.test`;
  const r = await agent.post('/api/candidates', {
    fullName: 'Candidato do Recrutador AN',
    email,
    phone: '+5511999991234',
  });
  expect(r.statusCode).toBe(201);
  return r.json().id as string;
}

describe('provisionamento do perfil AN', () => {
  it('somente o administrador Alpha master consegue convidar o perfil AN', async () => {
    const created = await admin.post('/api/users', {
      email: `${uniq('an-master')}@example.test`,
      fullName: 'Recrutador AN Criado pelo Master',
      kind: 'an_recruiter',
      companyId: null,
    });
    expect(created.statusCode).toBe(201);
    expect(created.body).not.toContain('CLIENTE-PRIVADO');

    const deniedByStaff = await staff.agent.post('/api/users', {
      email: `${uniq('an-staff')}@example.test`,
      fullName: 'Tentativa de convite',
      kind: 'an_recruiter',
      companyId: null,
    });
    expect(deniedByStaff.statusCode).toBe(403);

    const deniedByAn = await an.agent.post('/api/users', {
      email: `${uniq('an-self')}@example.test`,
      fullName: 'Tentativa própria',
      kind: 'alpha_admin',
      companyId: null,
    });
    expect(deniedByAn.statusCode).toBe(403);
  });

  it('o perfil permanece AN após aceitar o convite e não pode promover a própria conta', async () => {
    const me = await an.agent.get('/api/auth/me');
    expect(me.statusCode).toBe(200);
    expect(json(me).user).toMatchObject({ id: an.id, kind: 'an_recruiter', companyId: null });
    expect((await an.agent.patch(`/api/users/${an.id}`, { kind: 'alpha_admin' })).statusCode).toBe(403);
    expect((await an.agent.get('/api/users')).statusCode).toBe(403);
  });
});

describe('escopo e negação por padrão', () => {
  it('bloqueia endpoints de clientes, processos, painel, relatórios, auditoria e exportação', async () => {
    const denied = [
      '/api/dashboard',
      '/api/companies',
      '/api/processes',
      '/api/users',
      '/api/reports',
      '/api/audit',
      `/api/candidates/${alphaCandidateId}/export`,
      `/api/candidates/${alphaCandidateId}/admission`,
    ];
    for (const path of denied) {
      const r = await an.agent.get(path);
      expect(r.statusCode, path).toBe(403);
      expect(r.body, path).not.toContain('CLIENTE-PRIVADO-NAO-Vazar');
      expect(r.body, path).not.toContain('PROCESSO-INTERNO-NAO-VAZAR');
    }
  });

  it('a lista/detalhe só retornam cadastros do próprio AN e omitem dados internos e associações', async () => {
    anCandidateId = await createAnCandidate();
    const list = await an.agent.get('/api/candidates?page=1&pageSize=20');
    expect(list.statusCode).toBe(200);
    expect(json(list).items.map((c: { id: string }) => c.id)).toContain(anCandidateId);
    expect(json(list).items.map((c: { id: string }) => c.id)).not.toContain(alphaCandidateId);
    expect(list.body).not.toContain('CANDIDATO-ALPHA-NAO-VAZAR');
    expect(list.body).not.toContain('CLIENTE-PRIVADO-NAO-VAZAR');
    expect(list.body).not.toContain('PROCESSO-INTERNO-NAO-VAZAR');

    const detail = await an.agent.get(`/api/candidates/${anCandidateId}`);
    expect(detail.statusCode).toBe(200);
    expect(json(detail)).toMatchObject({ fullName: 'Candidato do Recrutador AN', applications: [], documents: [] });
    expect(json(detail)).not.toHaveProperty('salaryExpectation');
    expect(json(detail)).not.toHaveProperty('notes');
    expect(json(detail)).not.toHaveProperty('companyName');
    expect(json(detail)).not.toHaveProperty('processTitle');

    expect((await otherAn.agent.get(`/api/candidates/${anCandidateId}`)).statusCode).toBe(404);
    expect((await an.agent.get(`/api/candidates/${alphaCandidateId}`)).statusCode).toBe(404);
  });

  it('nega escritas fora do formulário básico e também protege a linha no banco', async () => {
    const rejectedCreate = await an.agent.post('/api/candidates', {
      fullName: 'Candidato com dados indevidos',
      email: `${uniq('an-privado')}@example.test`,
      salaryExpectation: 99999,
      notes: 'OBSERVACAO-ALPHA-NAO-EDITAVEL',
    });
    expect(rejectedCreate.statusCode).toBe(422);

    const current = json(await an.agent.get(`/api/candidates/${anCandidateId}`));
    const rejectedEdit = await an.agent.patch(`/api/candidates/${anCandidateId}`, {
      expectedVersion: current.version,
      notes: 'Tentativa de alterar observação Alpha',
    });
    expect(rejectedEdit.statusCode).toBe(422);

    const db = await ctx.deps.pools.app.connect();
    try {
      await db.query('begin');
      await db.query("select set_config('app.user_id', $1, true)", [an.id]);
      await expect(db.query('update candidates set notes = $1 where id = $2', ['Tentativa direta', anCandidateId]))
        .rejects.toMatchObject({ code: 'AS403' });
      await db.query('rollback');
    } finally {
      db.release();
    }
  });

  it('nega associação a processo mesmo se o administrador tentar vincular o recrutador', async () => {
    const r = await admin.put(`/api/processes/${secretProcessId}/members/${an.id}`, {
      canMoveStage: true,
      canDecide: false,
      canComment: true,
    });
    expect(r.statusCode).toBe(403);
  });

  it('as políticas RLS não devolvem linhas de clientes/processos/aplicações ao AN', async () => {
    const db = await ctx.deps.pools.app.connect();
    try {
      await db.query('begin');
      await db.query("select set_config('app.user_id', $1, true)", [an.id]);
      for (const table of ['companies', 'processes', 'applications', 'comments', 'application_history', 'audit_events']) {
        const r = await db.query(`select count(*)::int as n from ${table}`);
        expect(r.rows[0]!.n, table).toBe(0);
      }
      const own = await db.query('select count(*)::int as n from candidates where id = $1', [anCandidateId]);
      const other = await db.query('select count(*)::int as n from candidates where id = $1', [alphaCandidateId]);
      expect(own.rows[0]!.n).toBe(1);
      expect(other.rows[0]!.n).toBe(0);
      await db.query('rollback');
    } finally {
      db.release();
    }
  });
});

describe('feedback e documentos do candidato', () => {
  it('registra feedback separado das observações internas e não o expõe a outro AN', async () => {
    anCandidateId ??= await createAnCandidate();
    const created = await an.agent.post(`/api/candidates/${anCandidateId}/feedback`, {
      body: 'Entrevista inicial positiva; boa comunicação e experiência relevante.',
    });
    expect(created.statusCode).toBe(201);

    const ownFeedback = await an.agent.get(`/api/candidates/${anCandidateId}/feedback`);
    expect(ownFeedback.statusCode).toBe(200);
    expect(json(ownFeedback).items[0]).toMatchObject({
      body: 'Entrevista inicial positiva; boa comunicação e experiência relevante.',
      authorName: 'Você',
    });
    expect((await otherAn.agent.get(`/api/candidates/${anCandidateId}/feedback`)).statusCode).toBe(404);

    const alphaView = await admin.get(`/api/candidates/${anCandidateId}/feedback`);
    expect(alphaView.statusCode).toBe(200);
    expect(json(alphaView).items[0].body).toContain('boa comunicação');
    anApplicationId ??= await createApplication(admin, anCandidateId, secretProcessId);
    const comments = await client.agent.get(`/api/applications/${anApplicationId}/comments`);
    expect(comments.statusCode).toBe(200);
    expect(comments.body).not.toContain('boa comunicação');
  });

  it('aceita currículo e antecedentes, limita categorias e nega acesso cruzado', async () => {
    anCandidateId ??= await createAnCandidate();
    const cv = await upload(an.agent, anCandidateId, 'curriculo-an.pdf', 'application/pdf', PDF);
    expect(cv.statusCode).toBe(201);

    const criminal = multipartBody('antecedentes.pdf', 'application/pdf', PDF, 'antecedentes_criminais');
    const cr = await an.agent.request('POST', `/api/candidates/${anCandidateId}/documents`, criminal.payload, { 'content-type': criminal.contentType });
    expect(cr.statusCode).toBe(201);
    criminalDocumentId = cr.json().id as string;

    const detail = json(await an.agent.get(`/api/candidates/${anCandidateId}`));
    expect(detail.documents.map((d: { kind: string }) => d.kind)).toEqual(expect.arrayContaining(['curriculo', 'antecedentes_criminais']));
    expect((await an.agent.get(`/api/documents/${criminalDocumentId}/content`)).statusCode).toBe(200);
    expect((await otherAn.agent.get(`/api/documents/${criminalDocumentId}/content`)).statusCode).toBe(404);

    const disallowed = multipartBody('processos.pdf', 'application/pdf', PDF, 'processos');
    const no = await an.agent.request('POST', `/api/candidates/${anCandidateId}/documents`, disallowed.payload, { 'content-type': disallowed.contentType });
    expect(no.statusCode).toBe(422);
  });

  it('impede compartilhar antecedentes criminais com clientes, mesmo por ação Alpha', async () => {
    anCandidateId ??= await createAnCandidate();
    if (!criminalDocumentId) {
      const criminal = multipartBody('antecedentes-privados.pdf', 'application/pdf', PDF, 'antecedentes_criminais');
      const r = await an.agent.request('POST', `/api/candidates/${anCandidateId}/documents`, criminal.payload, { 'content-type': criminal.contentType });
      expect(r.statusCode).toBe(201);
      criminalDocumentId = r.json().id as string;
    }
    anApplicationId ??= await createApplication(admin, anCandidateId, secretProcessId);
    const attemptedShare = await admin.put(`/api/applications/${anApplicationId}/documents/${criminalDocumentId}`, { sharedWithClient: true });
    expect(attemptedShare.statusCode).toBe(403);
    expect((await client.agent.get(`/api/documents/${criminalDocumentId}/content`)).statusCode).toBe(404);
  });
});
