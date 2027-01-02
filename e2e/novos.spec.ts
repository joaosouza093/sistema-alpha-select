import { createHash, createHmac, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { creds, login } from './fixtures';

/** URL do banco de desenvolvimento (server/.env), para criar o link de acesso do candidato sem e-mail real. */
function ownerUrl() {
  try {
    return readFileSync('server/.env', 'utf8').match(/^DATABASE_OWNER_URL=(.+)$/m)?.[1]?.trim() ?? null;
  } catch {
    return null;
  }
}

/** Chamada à API na sessão da página (com o token CSRF), como a interface faz. */
async function apiCall<T>(page: Page, method: string, url: string, body?: unknown): Promise<T> {
  return page.evaluate(
    async ({ method, url, body }) => {
      const me = await (await fetch('/api/auth/me')).json();
      const r = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': me.csrfToken },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
      return r.json();
    },
    { method, url, body },
  ) as Promise<T>;
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function totp(secret: string) {
  let bits = 0, value = 0;
  const bytes: number[] = [];
  for (const ch of secret.replace(/\s/g, '')) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) bytes.push((value >>> (bits -= 8)) & 255);
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const h = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  const o = h[h.length - 1]! & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

test.describe('telas novas', () => {
  test('relatórios: filtros, resumo e CSV; equipe não vê o financeiro', async ({ page }) => {
    const c = creds();
    await login(page, c.admin);
    await page.getByRole('link', { name: 'Relatórios' }).click();
    await page.getByRole('button', { name: 'Últimos 12 meses' }).click();
    await expect(page.getByText('Funil de candidatos')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Financeiro por empresa' })).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Baixar tudo (CSV)' }).click();
    expect((await download).suggestedFilename()).toMatch(/^relatorio-completo-.*\.csv$/);

    await page.getByRole('button', { name: 'Sair' }).click();
    await login(page, c.staff);
    await page.goto('/relatorios');
    await expect(page.getByText('Funil de candidatos')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Financeiro por empresa' })).toHaveCount(0);
  });

  test('cobrança com boleto anexado aparece no Financeiro dos usuários da empresa', async ({ page }) => {
    const c = creds();
    await login(page, c.admin);
    await page.getByRole('link', { name: 'Cobranças' }).click();
    await page.getByRole('button', { name: 'Nova cobrança' }).click();
    const desc = `Recrutamento e seleção ${randomBytes(3).toString('hex')}`;
    await page.getByLabel(`Empresa Demo Alfa ${c.suffix}`).check();
    await page.getByLabel('Descrição').fill(desc);
    await page.getByLabel('Valor (R$)').fill('1.500,00');
    await page.getByLabel('Vencimento').fill(new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10));
    await page.getByLabel('Boleto').setInputFiles({
      name: 'boleto.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'),
    });
    await page.getByRole('button', { name: 'Criar cobrança' }).click();
    await expect(page.getByText(/1 cobrança\(s\) criada\(s\)/)).toBeVisible();
    await page.getByLabel('Buscar').fill(desc); // a lista é paginada
    await expect(page.getByRole('row', { name: new RegExp(desc) }).getByRole('link', { name: 'Boleto' })).toBeVisible();

    await page.getByRole('button', { name: 'Sair' }).click();
    await login(page, c.gestorAlfa);
    await page.getByRole('link', { name: 'Financeiro' }).click();
    const row = page.getByRole('row', { name: new RegExp(desc) });
    await expect(row).toBeVisible();
    await expect(row.getByRole('link', { name: 'Boleto' })).toHaveAttribute('href', /\/api\/billing\/files\/.+\/content/);
    // O RH interno da empresa também vê o Financeiro.
    await page.getByRole('button', { name: 'Sair' }).click();
    await login(page, c.rhAlfa);
    await page.getByRole('link', { name: 'Financeiro' }).click();
    await expect(page.getByRole('row', { name: new RegExp(desc) })).toBeVisible();
  });

  test('verificação em duas etapas: ativar com QR e entrar com o código', async ({ page }) => {
    const c = creds();
    await login(page, c.gestorAlfa);
    await page.goto('/conta');
    await page.getByRole('button', { name: 'Ativar' }).click();
    await page.getByLabel('Confirme sua senha').fill(c.gestorAlfa.senha);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('img', { name: 'QR code para o aplicativo autenticador' })).toBeVisible();
    const secret = await page.locator('.secret-code').innerText();
    await page.getByLabel('Código de 6 dígitos').fill(totp(secret));
    await page.getByRole('button', { name: 'Ativar', exact: true }).click();
    await expect(page.locator('.recovery-codes li')).toHaveCount(10);
    const recovery = (await page.locator('.recovery-codes li').first().innerText()).trim();

    await page.getByRole('button', { name: 'Sair' }).click();
    await page.goto('/entrar');
    await page.getByLabel('E-mail').fill(c.gestorAlfa.email);
    await page.getByLabel('Senha').fill(c.gestorAlfa.senha);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('heading', { name: 'Verificação em duas etapas' })).toBeVisible();
    await page.getByRole('button', { name: /código de recuperação/ }).click();
    await page.getByLabel('Código de recuperação').fill(recovery);
    await page.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Olá');
  });

  test('portal: candidatura com autorização de WhatsApp aparece para a equipe', async ({ page, browser }) => {
    const c = creds();
    await login(page, c.admin);
    const list = await apiCall<{ items: { id: string; title: string }[] }>(page, 'GET', '/api/processes?status=em_andamento');
    const processId = list.items[0]!.id;
    let job = await apiCall<{ version: number; publicSlug: string | null }>(page, 'GET', `/api/processes/${processId}/job`);
    await apiCall(page, 'PUT', `/api/processes/${processId}/job`, {
      expectedVersion: job.version, jobLocation: 'Remoto', workModel: 'remoto', employmentType: 'clt', requirements: null,
      benefits: null, salaryMinCents: null, salaryMaxCents: null, showCompany: false, screeningQuestions: [],
    });
    job = await apiCall(page, 'GET', `/api/processes/${processId}/job`);
    const pub = await apiCall<{ publicSlug: string }>(page, 'POST', `/api/processes/${processId}/publication`, {
      expectedVersion: job.version, publication: 'publicada',
    });

    const visitor = await browser.newPage();
    await visitor.goto(`/vagas/${pub.publicSlug}`);
    const email = `portal.${c.suffix}.${randomBytes(3).toString('hex')}@exemplo.invalid`;
    await visitor.getByLabel('Nome completo').fill('Pessoa Fictícia do Portal');
    await visitor.getByLabel('E-mail').fill(email);
    await visitor.getByLabel('Telefone / WhatsApp').fill('(11) 98765-4321');
    await visitor.getByLabel('Data de nascimento').fill('1992-03-15');
    // Mesmo formato do cadastro interno (dez/2026): CPF, CEP + endereço numa linha, formação numa linha.
    await expect(visitor.getByLabel('Escolaridade')).toHaveCount(0);
    await expect(visitor.getByLabel('Pretensão salarial (R$)')).toHaveCount(0);
    await visitor.getByLabel('CPF').fill('529.982.247-25');
    await visitor.getByLabel('CEP').fill('01310100');
    await visitor.getByLabel('Endereço completo').fill('Av. Paulista, 1000, apto 12, Bela Vista');
    // Sem acesso ao ViaCEP aqui: cidade e UF aparecem para digitar.
    await visitor.getByRole('textbox', { name: 'Cidade' }).fill('São Paulo');
    await visitor.getByLabel('UF').selectOption('SP');
    await visitor.getByLabel('Formação').fill('Superior em Administração');
    await visitor.getByLabel(/receber avisos sobre esta candidatura pelo WhatsApp/).check();
    await visitor.locator('#curriculo').setInputFiles({
      name: 'curriculo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'),
    });
    await visitor.getByLabel(/Li o aviso de privacidade/).check();
    await visitor.getByRole('button', { name: 'Enviar' }).click();
    await expect(visitor.getByText(/Recebid|Obrigad/i).first()).toBeVisible();
    await visitor.close();

    await page.goto('/candidatos');
    await page.getByLabel(/Buscar/).first().fill('Pessoa Fictícia do Portal');
    await page.getByRole('link', { name: 'Pessoa Fictícia do Portal' }).first().click();
    await expect(page.getByText(/aceita WhatsApp desde/)).toBeVisible();
  });

  test('Meus dados: candidato corrige os dados e liga o WhatsApp @mobile', async ({ page }) => {
    const url = ownerUrl();
    test.skip(!url, 'sem acesso ao banco de desenvolvimento');
    const c = creds();
    const email = `candidato1.${c.suffix}@exemplo.invalid`;
    const token = randomBytes(32).toString('base64url');
    const db = new pg.Client({ connectionString: url! });
    await db.connect();
    await db.query(
      `insert into candidate_access_tokens (token_hash, email, purpose, expires_at) values ($1, $2, 'acesso', now() + interval '1 hour')`,
      [createHash('sha256').update(token).digest(), email],
    );
    await db.end();

    await page.goto(`/meus-dados#token=${token}`);
    await expect(page.getByRole('heading', { name: 'Dados pessoais' })).toBeVisible();
    await page.getByLabel('Endereço completo').fill('Rua das Flores, 100, Centro');
    await page.getByLabel('Formação').fill('Técnico em Administração');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText('Dados atualizados.')).toBeVisible();
    await page.getByLabel(/Receber avisos pelo WhatsApp/).check();
    await expect(page.getByText(/receberá avisos pelo WhatsApp/)).toBeVisible();
    const scroll = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(scroll).toBeLessThanOrEqual(0);
  });

  test('privacidade: regra de retenção começa desligada e só o administrador acessa', async ({ page }) => {
    const c = creds();
    await login(page, c.admin);
    await page.getByRole('link', { name: 'Privacidade (LGPD)' }).click();
    await expect(page.getByLabel('Ativar exclusão automática')).not.toBeChecked();
    await page.getByRole('button', { name: 'Sair' }).click();
    await login(page, c.staff);
    await expect(page.getByRole('link', { name: 'Privacidade (LGPD)' })).toHaveCount(0);
    await page.goto('/privacidade');
    await expect(page.getByText(/não encontrad|indisponível/i).first()).toBeVisible();
  });

  test('importação de planilha: prévia com acentos do Excel e importação', async ({ page }) => {
    const c = creds();
    await login(page, c.admin);
    await page.goto('/candidatos');
    await page.getByRole('link', { name: 'Importar planilha' }).click();
    const tag = randomBytes(3).toString('hex');
    // Arquivo como o Excel em português salva: separador ";" e codificação Windows-1252 (latin1 cobre os acentos usados).
    const csv = `Nome;E-mail;Telefone;Cidade\r\nJoão Importação ${tag};joao.${tag}@exemplo.invalid;(11) 97777-${tag.slice(0, 4).replace(/\D/g, '1').padEnd(4, '1')};São Paulo\r\nSem e-mail ${tag};;;\r\nX;inválido;;\r\n`;
    await page.locator('input[type=file]').setInputFiles({ name: 'banco.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'latin1') });
    await expect(page.getByText('Serão importados')).toBeVisible();
    await expect(page.getByRole('cell', { name: `João Importação ${tag}` })).toBeVisible();
    await expect(page.getByText('Com erro', { exact: true }).first()).toBeVisible();
    await page.getByLabel('De onde vieram estes dados?').fill('Teste automático de importação');
    await page.getByRole('button', { name: 'Importar 2 candidato(s)' }).click();
    await expect(page.getByText('2 candidato(s) importado(s)').first()).toBeVisible();
  });

  test('comunicado: seleciona candidatos na lista e envia por e-mail', async ({ page }) => {
    const c = creds();
    await login(page, c.admin);
    await page.goto('/candidatos');
    await page.getByRole('checkbox', { name: /^Selecionar (?!todos)/ }).first().check();
    await page.getByRole('checkbox', { name: /^Selecionar (?!todos)/ }).nth(1).check();
    await expect(page.getByText('2 candidato(s) selecionado(s)')).toBeVisible();
    await page.getByRole('button', { name: 'Enviar comunicado' }).click();
    await expect(page.getByRole('heading', { name: 'Novo comunicado' })).toBeVisible();
    await expect(page.getByText('2 candidato(s) escolhido(s):')).toBeVisible();
    const assunto = `Atualização do banco de talentos ${randomBytes(3).toString('hex')}`;
    await page.getByLabel('Assunto').fill(assunto);
    await page.getByLabel('Mensagem').fill('Olá, {{candidato}}. Temos novas vagas abertas no portal.');
    await page.getByRole('button', { name: 'Enviar agora' }).click();
    await expect(page.getByText(/e-mail\(s\) enviado\(s\)/)).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(assunto) })).toBeVisible();
  });

  test('etapas: administrador cria etapa e ela é excluída', async ({ page }) => {
    const c = creds();
    await login(page, c.admin);
    await page.getByRole('link', { name: 'Etapas do processo' }).click();
    const nome = `Teste técnico ${randomBytes(2).toString('hex')}`;
    await page.getByRole('button', { name: 'Nova etapa' }).click();
    await page.getByLabel('Nome da etapa').fill(nome);
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByText(`4. ${nome}`)).toBeVisible();
    await expect(page.getByText('5. Aprovação')).toBeVisible();

    await page.getByRole('listitem').filter({ hasText: nome }).getByRole('button', { name: 'Excluir' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
    await expect(page.getByText(nome)).toHaveCount(0);
    await expect(page.getByText('4. Aprovação')).toBeVisible();
  });

  test('admissão: aprovado preenche os dados pessoais com o termo e a equipe vê na ficha', async ({ page }) => {
    const url = ownerUrl();
    test.skip(!url, 'sem acesso ao banco de desenvolvimento');
    const c = creds();
    await login(page, c.admin);
    const email = `admissao.${c.suffix}.${randomBytes(3).toString('hex')}@exemplo.invalid`;
    const cand = await apiCall<{ id: string }>(page, 'POST', '/api/candidates', { fullName: 'Pessoa Aprovada Teste', email, confirmDuplicate: true });
    const procs = await apiCall<{ items: { id: string }[] }>(page, 'GET', '/api/processes?status=em_andamento');
    const app = await apiCall<{ id: string }>(page, 'POST', '/api/applications', { candidateId: cand.id, processId: procs.items[0]!.id });
    const stages = await apiCall<{ items: { id: number }[] }>(page, 'GET', '/api/stages');
    for (const s of stages.items.slice(1)) {
      const a = await apiCall<{ version: number }>(page, 'GET', `/api/applications/${app.id}`);
      await apiCall(page, 'POST', `/api/applications/${app.id}/move`, { toStageId: s.id, expectedVersion: a.version });
    }
    const a = await apiCall<{ version: number }>(page, 'GET', `/api/applications/${app.id}`);
    await apiCall(page, 'POST', `/api/applications/${app.id}/decision`, { decision: 'aprovado', expectedVersion: a.version });

    const token = randomBytes(32).toString('base64url');
    const db = new pg.Client({ connectionString: url! });
    await db.connect();
    await db.query(
      `insert into candidate_access_tokens (token_hash, email, purpose, expires_at) values ($1, $2, 'admissao', now() + interval '1 hour')`,
      [createHash('sha256').update(token).digest(), email],
    );
    await db.end();

    const visitor = await page.context().browser()!.newPage();
    await visitor.goto(`/meus-dados#token=${token}`);
    await expect(visitor.getByRole('heading', { name: 'Dados pessoais para admissão' })).toBeVisible();
    const form = visitor.locator('section', { has: visitor.getByRole('heading', { name: 'Dados pessoais para admissão' }) });
    await form.getByLabel('Data de nascimento').fill('1991-02-03');
    await form.getByLabel('Sexo').selectOption('feminino');
    await form.getByLabel('Estado civil').selectOption('solteiro');
    await form.getByLabel('Naturalidade (cidade)').fill('Santos');
    await form.getByLabel('Naturalidade (UF)').selectOption('SP');
    await form.getByLabel('CPF').fill('52998224725');
    await form.getByRole('textbox', { name: 'RG', exact: true }).fill('11.222.333-4');
    await form.getByLabel('Órgão emissor do RG').fill('SSP');
    await form.getByLabel('UF do RG').selectOption('SP');
    await form.getByLabel('Data de emissão do RG').fill('2012-01-15');
    await form.getByLabel('Endereço completo').fill('Rua das Palmeiras, 50, Centro, Santos/SP, 11010-000');
    await form.getByLabel('Telefone celular').fill('(13) 98888-1234');
    await form.getByLabel('Nome completo da mãe').fill('Joana Teste');
    await expect(form.getByRole('button', { name: 'Enviar dados' })).toBeDisabled();
    await form.getByLabel(/declaro que as informações fornecidas são verdadeiras/).check();
    await form.getByRole('button', { name: 'Enviar dados' }).click();
    await expect(visitor.getByText('Dados para admissão enviados. Obrigado!')).toBeVisible();
    // Documentos da admissão: anexa o RG (frente e verso) e remove um.
    const docs = visitor.locator('section', { has: visitor.getByRole('heading', { name: 'Documentos para a admissão' }) });
    await expect(docs.getByText('0 de 10')).toBeVisible();
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
    await docs.locator('#adm-rg').setInputFiles([
      { name: 'rg-frente.pdf', mimeType: 'application/pdf', buffer: pdf },
      { name: 'rg-verso.pdf', mimeType: 'application/pdf', buffer: pdf },
    ]);
    await expect(docs.getByText('rg-verso.pdf')).toBeVisible();
    await expect(docs.getByText('1 de 10')).toBeVisible();
    await expect(docs.getByRole('button', { name: 'Anexar RG' })).toHaveText('Anexar mais');
    await docs.locator('.admission-files li', { hasText: 'rg-verso.pdf' }).getByRole('button', { name: 'Remover' }).click();
    await expect(docs.getByText('rg-verso.pdf')).toHaveCount(0);
    await visitor.close();

    await page.goto(`/candidatos/${cand.id}`);
    await expect(page.getByText('529.982.247-25')).toBeVisible();
    await expect(page.getByText('Documentos da admissão · 1 de 10 obrigatórios')).toBeVisible();
    await expect(page.getByText('Joana Teste')).toBeVisible();
    await page.getByRole('tab', { name: /Documentos/ }).click();
    await expect(page.getByLabel('Tipo').locator('option', { hasText: 'Antecedentes criminais' })).toHaveCount(1);
    await expect(page.getByLabel('Tipo').locator('option', { hasText: 'Processos' })).toHaveCount(1);
    await expect(page.getByRole('cell', { name: 'Admissão · RG' })).toBeVisible();
  });
  test('envio ao cliente: a Alpha escolhe os documentos do cadastro que vão junto', async ({ page }) => {
    const c = creds();
    await login(page, c.admin);
    const cand = await apiCall<{ id: string }>(page, 'POST', '/api/candidates', {
      fullName: `Pessoa Envio ${randomBytes(2).toString('hex')}`, email: `envio.${c.suffix}.${randomBytes(3).toString('hex')}@exemplo.invalid`, confirmDuplicate: true,
    });
    for (const kind of ['curriculo', 'antecedentes_criminais']) {
      await page.evaluate(async ({ id, kind }) => {
        const me = await (await fetch('/api/auth/me')).json();
        const fd = new FormData();
        fd.append('kind', kind);
        fd.append('file', new File(['%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'], `${kind}.pdf`, { type: 'application/pdf' }));
        const r = await fetch(`/api/candidates/${id}/documents`, { method: 'POST', body: fd, headers: { 'X-CSRF-Token': me.csrfToken } });
        if (!r.ok) throw new Error(await r.text());
      }, { id: cand.id, kind });
    }
    const procs = await apiCall<{ items: { id: string }[] }>(page, 'GET', '/api/processes?status=em_andamento');
    const app = await apiCall<{ id: string }>(page, 'POST', '/api/applications', { candidateId: cand.id, processId: procs.items[0]!.id });
    await apiCall(page, 'PUT', `/api/applications/${app.id}/evaluation`, { expectedVersion: null, triageStatus: 'aprovado_interno', ratings: [], reason: null, notes: null });

    await page.goto(`/participacoes/${app.id}?aba=triagem`);
    await page.getByRole('button', { name: 'Enviar ao cliente' }).click();
    const dialog = page.getByRole('dialog');
    // Pedido de 29/11/2026: tudo vem marcado; a Alpha desmarca o que não deve ir.
    await expect(dialog.getByLabel(/^Currículo: curriculo\.pdf/)).toBeChecked();
    await expect(dialog.getByLabel(/^Antecedentes criminais: antecedentes_criminais\.pdf/)).toBeChecked();
    await expect(dialog.getByLabel('Telefone')).toBeChecked();
    await dialog.getByLabel(/^Antecedentes criminais/).uncheck();
    await dialog.getByRole('button', { name: 'Enviar', exact: true }).click();
    await expect(page.getByText(/enviado\(s\) ao cliente/)).toBeVisible();
    const docs = await apiCall<{ items: { kind: string; sharedWithClient: boolean }[] }>(page, 'GET', `/api/applications/${app.id}/candidate-documents`);
    expect(docs.items.filter((d) => d.sharedWithClient).map((d) => d.kind)).toEqual(['curriculo']);
  });

  test('candidato com cadastro se candidata a outra vaga sem preencher tudo de novo', async ({ page }) => {
    const url = ownerUrl();
    test.skip(!url, 'sem acesso ao banco de desenvolvimento');
    const c = creds();
    await login(page, c.admin);
    const email = `rapida.${c.suffix}.${randomBytes(3).toString('hex')}@exemplo.invalid`;
    await apiCall(page, 'POST', '/api/candidates', { fullName: 'Pessoa Já Cadastrada', email, confirmDuplicate: true });
    const jobs = await apiCall<{ items: { slug: string; title: string }[] }>(page, 'GET', '/api/public/jobs');
    test.skip(!jobs.items.length, 'sem vaga publicada');
    const job = jobs.items[0]!;

    const visitor = await page.context().browser()!.newPage();
    await visitor.goto(`/vagas/${job.slug}`);
    await visitor.getByRole('button', { name: 'Usar meu cadastro' }).click();
    await visitor.getByLabel('E-mail do cadastro').fill(email);
    await visitor.getByRole('button', { name: 'Receber link' }).click();
    await expect(visitor.getByText(/Abra o link do e-mail/)).toBeVisible();

    const token = randomBytes(32).toString('base64url');
    const db = new pg.Client({ connectionString: url! });
    await db.connect();
    await db.query(
      `insert into candidate_access_tokens (token_hash, email, purpose, expires_at) values ($1, $2, 'acesso', now() + interval '1 hour')`,
      [createHash('sha256').update(token).digest(), email],
    );
    await db.end();
    await visitor.goto(`/meus-dados#token=${token}&vaga=${job.slug}`);
    const form = visitor.getByRole('form', { name: `Candidatura para ${job.title}` });
    for (const group of await form.getByRole('group').all()) await group.getByLabel('Sim').check();
    await form.getByLabel(/Li o aviso de privacidade/).check();
    await form.getByRole('button', { name: 'Enviar candidatura' }).click();
    await expect(visitor.getByText(/Candidatura enviada para a vaga/)).toBeVisible();
    await expect(visitor.getByText('Candidatura enviada', { exact: true }).first()).toBeVisible();
  });
  test('cliente avalia pela lista (Aprovar) e o administrador arquiva e exclui processo', async ({ page }) => {
    const c = creds();
    await login(page, c.admin);
    const procs = await apiCall<{ items: { id: string; title: string }[] }>(page, 'GET', `/api/processes?q=${encodeURIComponent('Analista Administrativo')}`);
    const p1 = procs.items[0]!.id;
    const members = await apiCall<{ items: { userId: string; fullName: string }[] }>(page, 'GET', `/api/processes/${p1}/members`);
    const rh = members.items.find((m) => m.fullName === 'RH Interno Alfa')!;
    await apiCall(page, 'PUT', `/api/processes/${p1}/members/${rh.userId}`, { canMoveStage: true, canDecide: true, canComment: true });
    const name = `Pessoa Lista ${randomBytes(2).toString('hex')}`;
    const cand = await apiCall<{ id: string }>(page, 'POST', '/api/candidates', { fullName: name, email: `lista.${c.suffix}.${randomBytes(3).toString('hex')}@exemplo.invalid`, confirmDuplicate: true });
    const inc = await apiCall<{ releasedToClient: boolean }>(page, 'POST', '/api/applications', { candidateId: cand.id, processId: p1, releaseToClient: true });
    expect(inc.releasedToClient).toBe(true);

    // Processo novo para arquivar e excluir pela lista.
    const detail = await apiCall<{ companyId: string }>(page, 'GET', `/api/processes/${p1}`);
    const title = `Processo descartável ${randomBytes(2).toString('hex')}`;
    await apiCall(page, 'POST', '/api/processes', { companyId: detail.companyId, title, description: null });
    await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Processos seletivos' }).click();
    await page.getByLabel('Situação').selectOption('');
    const row = page.getByRole('row', { name: new RegExp(title) });
    await row.getByRole('button', { name: 'Arquivar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Arquivar' }).click();
    await expect(page.getByRole('row', { name: new RegExp(title) })).toHaveCount(0);
    await page.getByLabel('Situação').selectOption('arquivado');
    await page.getByRole('row', { name: new RegExp(title) }).getByRole('button', { name: 'Excluir' }).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByRole('textbox').fill('EXCLUIR');
    await dlg.getByRole('button', { name: 'Excluir definitivamente' }).click();
    await expect(page.getByText(/Processo excluído/)).toBeVisible();
    await expect(page.getByRole('row', { name: new RegExp(title) })).toHaveCount(0);

    await page.getByRole('button', { name: 'Sair' }).click();
    await login(page, c.rhAlfa);
    await page.goto(`/processos/${p1}`);
    const card = page.getByRole('article', { name: `Candidato ${name}` });
    await expect(page.getByText(/Arraste um cartão/)).toHaveCount(0);
    await card.getByRole('button', { name: 'Aprovar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Aprovar' }).click();
    await expect(page.getByText(/aprovado\(a\)\. A Alpha Select foi avisada/)).toBeVisible();
    const done = page.locator('section', { has: page.getByRole('heading', { name: /^Já avaliados/ }) });
    await expect(done.getByRole('article', { name: `Candidato ${name}` }).getByText('Aprovado', { exact: true })).toBeVisible();
  });
});
