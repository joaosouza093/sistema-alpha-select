import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Agent, PDF, PORTAL_PROFILE, addMember, bootstrapAdmin, createApplication, createCandidate, createCompany, createProcess,
  inviteUser, json, setupApp, uniq, type TestCtx,
} from './helpers.js';

// Pedidos da Alpha Select de dezembro/2026.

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
  const client = await inviteUser(ctx, admin, 'client_manager', companyId);
  await addMember(admin, processId, staff.id, { canMoveStage: true });
  await addMember(admin, processId, client.id, { canDecide: true });
  return { companyId, processId, staff, client };
}
const version = async (id: string) => json(await admin.get(`/api/applications/${id}`)).version as number;

function applyBody(data: Record<string, unknown>) {
  const boundary = `----dez${Date.now()}`;
  const head =
    `--${boundary}\r\nContent-Disposition: form-data; name="dados"\r\n\r\n${JSON.stringify(data)}\r\n` +
    `--${boundary}\r\nContent-Disposition: form-data; name="curriculo"; filename="cv.pdf"\r\nContent-Type: application/pdf\r\n\r\n`;
  return {
    payload: Buffer.concat([Buffer.from(head), PDF, Buffer.from(`\r\n--${boundary}--\r\n`)]),
    headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
  };
}

describe('idade e região na ficha', () => {
  it('equipe e cliente veem idade e cidade/UF do candidato, no quadro e na participação', async () => {
    const { processId, client } = await scenario();
    const year = new Date().getFullYear() - 30;
    const cand = await createCandidate(admin, { fullName: 'Rita Região', birthDate: `${year}-01-01`, city: 'Campinas', state: 'SP' });
    const app = await createApplication(admin, cand, processId);
    const seen = json(await client.agent.get(`/api/applications/${app}`));
    expect(seen).toMatchObject({ candidateAge: 30, candidateCity: 'Campinas', candidateState: 'SP' });
    const card = json(await client.agent.get(`/api/processes/${processId}/board`)).cards[0];
    expect(card).toMatchObject({ candidateAge: 30, candidateCity: 'Campinas', candidateState: 'SP' });
  });
});

describe('pergunta com resposta livre', () => {
  it('a vaga aceita pergunta de texto; o candidato escreve e a equipe lê a resposta', async () => {
    const { processId } = await scenario();
    let p = json(await admin.get(`/api/processes/${processId}/job`));
    const put = await admin.put(`/api/processes/${processId}/job`, {
      expectedVersion: p.version, jobLocation: 'São Paulo/SP', workModel: 'presencial', employmentType: 'clt', showCompany: false,
      requirements: null, benefits: null, salaryMinCents: null, salaryMaxCents: null,
      screeningQuestions: [
        { text: 'Tem disponibilidade para viagens?', eliminatory: true, expected: 'sim' },
        { text: 'Conte sua última experiência', type: 'texto', eliminatory: true },
      ],
    });
    expect(put.statusCode).toBe(200);
    p = json(await admin.get(`/api/processes/${processId}/job`));
    expect(p.screeningQuestions[1]).toMatchObject({ type: 'texto', eliminatory: false });
    const slug = json(await admin.post(`/api/processes/${processId}/publication`, { expectedVersion: p.version, publication: 'publicada' })).publicSlug;
    const qs = json(await new Agent(ctx).get(`/api/public/jobs/${slug}`)).questions;
    expect(qs.map((q: any) => q.type)).toEqual(['sim_nao', 'texto']);
    const data = { fullName: 'Pessoa Texto', email: `${uniq('txt')}@example.test`, phone: '11988887777', acceptPrivacy: true, ...PORTAL_PROFILE };
    const send = (answers: unknown) => {
      const b = applyBody({ ...data, answers });
      return new Agent(ctx).request('POST', `/api/public/jobs/${slug}/apply`, b.payload, b.headers);
    };
    expect((await send([{ id: qs[0].id, answer: 'sim' }, { id: qs[1].id, answer: '   ' }])).statusCode).toBe(422);
    expect((await send([{ id: qs[0].id, answer: 'talvez' }, { id: qs[1].id, answer: 'Vendas' }])).statusCode).toBe(422);
    expect((await send([{ id: qs[0].id, answer: 'sim' }, { id: qs[1].id, answer: 'Três anos como assistente.' }])).statusCode).toBe(201);
    const card = json(await admin.get(`/api/processes/${processId}/board`)).cards[0];
    const intake = json(await admin.get(`/api/applications/${card.id}/intake`));
    expect(intake.screeningFailed).toBe(false);
    expect(intake.answers[1]).toMatchObject({ type: 'texto', answer: 'Três anos como assistente.' });
  });
});

describe('cobrança de vários candidatos', () => {
  it('uma cobrança liga dois aprovados; editar troca a lista; o cliente vê todos', async () => {
    const { companyId, processId, client } = await scenario();
    const a1 = await createApplication(admin, await createCandidate(admin, { fullName: 'Ana Um' }), processId);
    const a2 = await createApplication(admin, await createCandidate(admin, { fullName: 'Bia Dois' }), processId);
    for (const a of [a1, a2]) {
      expect((await client.agent.post(`/api/applications/${a}/decision`, { decision: 'aprovado', expectedVersion: await version(a) })).statusCode).toBe(200);
    }
    await admin.patch(`/api/companies/${companyId}`, { billingEmail: `${uniq('fin')}@example.test` });
    const r = await admin.post('/api/billing/charges', {
      companyIds: [companyId], description: 'Recrutamento — 2 vagas', amountCents: 500_000, dueDate: '2099-03-01',
      applicationIds: [a1, a2], guaranteeDays: 30, guaranteeStart: '2099-02-01',
    });
    expect(r.statusCode).toBe(201);
    const id = json(r).ids[0];
    const names = async (a: Agent, url: string, pick: (d: any) => any) => pick(json(await a.get(url))).candidates.map((x: any) => x.candidateName);
    expect(await names(admin, `/api/billing/charges/${id}`, (d) => d)).toEqual(['Ana Um', 'Bia Dois']);
    expect(await names(client.agent, '/api/client/finance', (d) => d.charges.find((c: any) => c.id === id))).toEqual(['Ana Um', 'Bia Dois']);
    const v = json(await admin.get(`/api/billing/charges/${id}`)).version;
    expect((await admin.patch(`/api/billing/charges/${id}`, { expectedVersion: v, applicationIds: [a2] })).statusCode).toBe(200);
    expect(await names(admin, `/api/billing/charges/${id}`, (d) => d)).toEqual(['Bia Dois']);
  });
});

describe('equipe Alpha arquiva e exclui processo (documento de 29/11, item 01)', () => {
  it('quem participa do processo arquiva e exclui; não muda título; fora do processo não', async () => {
    const { processId, staff } = await scenario();
    const outsider = await inviteUser(ctx, admin, 'alpha_staff');
    const v = async () => json(await admin.get(`/api/processes/${processId}`)).version;
    expect((await outsider.agent.patch(`/api/processes/${processId}`, { expectedVersion: await v(), status: 'arquivado' })).statusCode).not.toBe(200);
    expect((await staff.agent.patch(`/api/processes/${processId}`, { expectedVersion: await v(), title: 'Outro título' })).statusCode).toBe(403);
    expect((await staff.agent.patch(`/api/processes/${processId}`, { expectedVersion: await v(), status: 'arquivado' })).statusCode).toBe(200);
    expect(json(await admin.get(`/api/processes/${processId}`)).status).toBe('arquivado');
    expect((await outsider.agent.delete(`/api/processes/${processId}`)).statusCode).not.toBe(200);
    expect((await staff.agent.delete(`/api/processes/${processId}`)).statusCode).toBe(200);
  });
});

describe('cadastro interno simplificado', () => {
  it('CPF validado e guardado só com números; endereço completo numa linha (até 300)', async () => {
    const bad = await admin.post('/api/candidates', { fullName: 'Pessoa CPF', cpf: '123.456.789-00' });
    expect(bad.statusCode).toBe(422);
    expect(json(bad).error.fields).toHaveProperty('cpf');
    const address = 'Rua das Palmeiras, 1234, Bloco B, Apartamento 56, Condomínio Jardim das Flores, Vila Nova Conceição, ' +
      'próximo ao mercado municipal, referência portão azul';
    const id = await createCandidate(admin, { fullName: 'Pessoa CPF', cpf: '529.982.247-25', postalCode: '01310-100', addressStreet: address });
    const c = json(await admin.get(`/api/candidates/${id}`));
    expect(c).toMatchObject({ cpf: '52998224725', addressStreet: address });
    const v = c.version;
    expect((await admin.patch(`/api/candidates/${id}`, { expectedVersion: v, cpf: null })).statusCode).toBe(200);
    expect(json(await admin.get(`/api/candidates/${id}`)).cpf).toBeNull();
  });
});

describe('convite quando o e-mail falha', () => {
  it('cria o convite e devolve o link ao administrador para mandar por WhatsApp', async () => {
    const original = ctx.mailer.send.bind(ctx.mailer);
    ctx.mailer.send = async () => { throw new Error('Invalid login: 535 Username and Password not accepted'); };
    try {
      const r = await admin.post('/api/users', { email: `${uniq('conv')}@example.test`, fullName: 'Pessoa Convite', kind: 'alpha_staff' });
      expect(r.statusCode).toBe(201);
      expect(json(r)).toMatchObject({ emailSent: false, emailError: expect.any(String) });
      expect(json(r).inviteLink).toMatch(/\/convite#token=/);
      // A mensagem técnica do servidor de e-mail não vai para a tela.
      expect(JSON.stringify(json(r))).not.toContain('535');
    } finally {
      ctx.mailer.send = original;
    }
    const ok = await admin.post('/api/users', { email: `${uniq('conv')}@example.test`, fullName: 'Pessoa Convite 2', kind: 'alpha_staff' });
    expect(json(ok)).toMatchObject({ emailSent: true });
  });
});
