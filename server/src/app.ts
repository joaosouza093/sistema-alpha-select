import path from 'node:path';
import { existsSync } from 'node:fs';
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import { z } from 'zod';
import type { Deps } from './lib/context.js';
import { AppError, forbidden, fromPgError, unauthorized } from './lib/errors.js';
import { ValidationError } from './lib/validate.js';
import { safeEqual } from './lib/crypto.js';
import { resolveSession } from './modules/auth/service.js';
import { registerAuthRoutes, sessionCookieName } from './modules/auth/routes.js';
import { registerUserRoutes } from './modules/users/routes.js';
import { registerCompanyRoutes } from './modules/companies/routes.js';
import { registerProcessRoutes } from './modules/processes/routes.js';
import { registerCandidateRoutes } from './modules/candidates/routes.js';
import { registerApplicationRoutes } from './modules/applications/routes.js';
import { registerDocumentRoutes } from './modules/documents/routes.js';
import { registerDashboardRoutes } from './modules/dashboard/routes.js';
import { registerAuditRoutes } from './modules/audit/routes.js';
import { registerSignupRoutes } from './modules/signup/routes.js';
import { registerBillingRoutes } from './modules/billing/routes.js';
import { registerBillingFileRoutes } from './modules/billing/files.js';
import { registerContractRoutes } from './modules/billing/contracts.js';
import { registerJobRoutes } from './modules/jobs/routes.js';
import { registerPublicRoutes } from './modules/public/routes.js';
import { registerLeadRoutes } from './modules/leads/routes.js';
import { registerMessageRoutes } from './modules/messages/routes.js';
import { registerCampaignRoutes } from './modules/messages/campaigns.js';
import { registerStageRoutes } from './modules/stages/routes.js';
import { registerAdmissionRoutes } from './modules/candidates/admission.js';
import { registerReportRoutes } from './modules/reports/routes.js';
import { registerPrivacyRoutes } from './modules/privacy/routes.js';
import { registerWhatsAppRoutes } from './modules/whatsapp/routes.js';
import { registerCandidateImportRoutes } from './modules/candidates/import.js';
import { registerCandidatePortalRoutes } from './modules/candidate-portal/routes.js';

z.config(z.locales.pt());

declare module 'fastify' {
  interface FastifyContextConfig {
    public?: boolean;
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const AN_ALLOWED_ROUTES = new Set([
  'GET /api/auth/me',
  'POST /api/auth/logout',
  'GET /api/auth/mfa',
  'POST /api/auth/mfa/setup',
  'POST /api/auth/mfa/confirm',
  'POST /api/auth/mfa/disable',
  'POST /api/auth/mfa/recovery-codes',
  'POST /api/auth/password/change',
  'POST /api/auth/password-reset/request',
  'POST /api/auth/password-reset/confirm',
  'GET /api/candidates',
  'GET /api/candidates/tags',
  'POST /api/candidates/check-duplicates',
  'POST /api/candidates',
  'GET /api/candidates/:id',
  'PATCH /api/candidates/:id',
  'GET /api/candidates/:id/feedback',
  'POST /api/candidates/:id/feedback',
  'POST /api/candidates/:id/documents',
  'GET /api/documents/:id/content',
  'DELETE /api/documents/:id',
]);

function logHealthFailure(app: FastifyInstance, e: { code?: string; message?: string }) {
  app.log.error({ code: e.code }, 'health: falha no banco');
}

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const { config } = deps;
  const app = Fastify({
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 256 * 1024,
    logger:
      config.LOG_LEVEL === 'silent'
        ? false
        : {
            level: config.LOG_LEVEL,
            // Nunca registrar cookies, cabeçalhos de autenticação, corpos ou query strings.
            serializers: {
              req: (req) => ({ method: req.method, url: req.url.split('?')[0], id: req.id }),
              res: (res) => ({ statusCode: res.statusCode }),
            },
          },
  });

  await app.register(cookie);
  await app.register(multipart, { throwFileSizeLimit: false });
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        frameSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
        ...(config.secureCookies ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    crossOriginEmbedderPolicy: false,
    hsts: config.secureCookies ? { maxAge: 31536000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'no-referrer' },
  });

  // CORS: por padrão, somente mesma origem. Origens extras só por configuração explícita.
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin;
    if (!origin) return;
    const self = new URL(config.APP_URL).origin;
    const allowed = origin === self || config.corsOrigins.includes(origin);
    if (!allowed) {
      if (req.url.startsWith('/api/')) throw forbidden('Origem não permitida.');
      return;
    }
    if (origin !== self) {
      reply.header('Access-Control-Allow-Origin', origin);
      reply.header('Access-Control-Allow-Credentials', 'true');
      reply.header('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        reply.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE');
        reply.header('Access-Control-Allow-Headers', 'Content-Type,X-CSRF-Token');
        return reply.code(204).send();
      }
    }
  });

  // Autenticação e CSRF para toda a API.
  app.addHook('preHandler', async (req, reply) => {
    if (!req.url.startsWith('/api/')) return;
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Robots-Tag', 'noindex, nofollow');
    const isPublic = req.routeOptions.config?.public === true;
    const token = req.cookies[sessionCookieName(deps)];
    if (token) {
      const user = await resolveSession(deps, token);
      if (user) req.authUser = user;
    }
    if (
      req.authUser?.kind === 'an_recruiter' &&
      !AN_ALLOWED_ROUTES.has(`${req.method} ${req.routeOptions.url ?? ''}`)
    ) {
      throw forbidden();
    }
    if (isPublic) return;
    if (!req.authUser) throw unauthorized();
    if (!SAFE_METHODS.has(req.method)) {
      const header = req.headers['x-csrf-token'];
      if (typeof header !== 'string' || !safeEqual(header, req.authUser.csrfToken)) {
        throw forbidden('Falha de verificação de segurança (CSRF). Recarregue a página.');
      }
    }
  });

  app.setErrorHandler((err, req, reply) => {
    let e: AppError | null = err instanceof AppError ? err : fromPgError(err);
    const fe = err as { statusCode?: number; code?: string };
    if (!e && fe.statusCode === 413) e = new AppError(413, 'too_large', 'Conteúdo acima do limite permitido.');
    if (!e && fe.statusCode === 415) e = new AppError(415, 'unsupported', 'Tipo de conteúdo não suportado.');
    if (!e && fe.statusCode === 400) e = new AppError(400, 'bad_request', 'Requisição inválida.');
    if (!e && fe.statusCode === 406) e = new AppError(406, 'bad_request', 'Requisição inválida.');
    if (!e) {
      req.log.error({ err: { message: (err as Error).message, code: fe.code } }, 'erro não tratado');
      e = new AppError(500, 'internal', 'Erro interno. Tente novamente em instantes.');
    }
    const payload: Record<string, unknown> = { code: e.code, message: e.message };
    if (e instanceof ValidationError) payload.fields = e.fields;
    const extra = (err as { extra?: unknown }).extra;
    if (extra) payload.details = extra;
    reply.header('Cache-Control', 'no-store');
    return reply.code(e.status).send({ error: payload });
  });

  registerAuthRoutes(app, deps);
  registerUserRoutes(app, deps);
  registerCompanyRoutes(app, deps);
  registerProcessRoutes(app, deps);
  registerCandidateRoutes(app, deps);
  registerApplicationRoutes(app, deps);
  registerDocumentRoutes(app, deps);
  registerDashboardRoutes(app, deps);
  registerAuditRoutes(app, deps);
  registerSignupRoutes(app, deps);
  registerBillingRoutes(app, deps);
  registerBillingFileRoutes(app, deps);
  registerContractRoutes(app, deps);
  registerJobRoutes(app, deps);
  registerPublicRoutes(app, deps);
  registerLeadRoutes(app, deps);
  registerMessageRoutes(app, deps);
  registerCampaignRoutes(app, deps);
  registerStageRoutes(app, deps);
  registerAdmissionRoutes(app, deps);
  registerReportRoutes(app, deps);
  registerPrivacyRoutes(app, deps);
  registerWhatsAppRoutes(app, deps);
  registerCandidateImportRoutes(app, deps);
  registerCandidatePortalRoutes(app, deps);

  /**
   * Saúde da API e da conexão com o banco. Em caso de falha, informa apenas a
   * CATEGORIA do problema (sem mensagens internas, hosts ou credenciais).
   */
  app.get('/api/health', { config: { public: true } }, async (_req, reply) => {
    try {
      await deps.pools.owner.query('select 1');
      const aviso: string[] = [];
      if (deps.dbInfo?.tlsUnverified) aviso.push('conexão criptografada, mas sem verificação do certificado: configure DATABASE_SSL_CA');
      if (deps.dbInfo?.auto) aviso.push('endereço do banco descoberto automaticamente (o configurado não funcionou)');
      let documentos = config.STORAGE_DRIVER === 'supabase' ? 'Supabase Storage' : 'disco do servidor';
      if (deps.dbInfo?.storageFallback) {
        documentos = 'banco de dados (Supabase Storage sem chave service_role válida)';
      } else if (config.STORAGE_DRIVER === 'supabase') {
        const { probeSupabaseStorage } = await import('./lib/storage.js');
        const status = await probeSupabaseStorage(config.SUPABASE_URL!, config.SUPABASE_SERVICE_ROLE_KEY!, config.SUPABASE_BUCKET).catch(() => 0);
        if (status !== 200) {
          documentos = `Supabase Storage recusou a chave ou o bucket (HTTP ${status || 'sem resposta'})`;
          aviso.push('uploads vão falhar: confira SUPABASE_SERVICE_ROLE_KEY e o bucket documentos-candidatos');
        }
      }
      return { ok: true, banco: 'ok', documentos, ...(aviso.length ? { aviso } : {}) };
    } catch (err) {
      const e = err as { code?: string; message?: string };
      const msg = (e.message ?? '').toLowerCase();
      const code = e.code ?? '';
      let banco = 'falha de conexão com o banco';
      if (code === '28P01' || msg.includes('password authentication')) banco = 'senha do banco recusada';
      else if (msg.includes('tenant or user not found')) banco = 'usuário ou host do pooler do Supabase incorreto';
      else if (code === 'ERR_INVALID_URL' || msg.includes('invalid url'))
        banco = 'endereço do banco malformado (confira DATABASE_URL e DATABASE_OWNER_URL; sem >>> <<< nem espaços)';
      else if (msg.includes('certificate') || msg.includes('self-signed') || msg.includes('ssl') || msg.includes('tls') || code.startsWith('ERR_OSSL'))
        banco = 'falha no certificado TLS (confira DATABASE_SSL_CA)';
      else if (['ENOTFOUND', 'EAI_AGAIN'].includes(code)) banco = 'host do banco não encontrado';
      else if (['ENETUNREACH', 'EHOSTUNREACH', 'EADDRNOTAVAIL'].includes(code))
        banco = 'sem rota até o banco: use o host do pooler (aws-...pooler.supabase.com), não db.<ref>.supabase.co (só IPv6)';
      else if (['ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET'].includes(code) || msg.includes('timeout'))
        banco = 'banco inacessível ou tempo esgotado (host ou porta)';
      else if (msg.includes('terminated') || msg.includes('closed')) banco = 'conexão encerrada pelo banco/pooler';
      logHealthFailure(app, e);
      reply.code(503);
      // Código técnico (ex.: ERR_INVALID_URL, ENETUNREACH, 28P01) ajuda o diagnóstico e não contém dados.
      return { ok: false, banco, codigo: /^[A-Z0-9_]{2,40}$/.test(code) ? code : undefined };
    }
  });

  // Frontend compilado (homologação/produção).
  const webDir = config.WEB_DIST_DIR ? path.resolve(config.WEB_DIST_DIR) : null;
  if (webDir && existsSync(webDir)) {
    // Carregado só quando necessário: em Netlify Functions o site é servido pelo próprio Netlify.
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, {
      root: webDir,
      wildcard: true,
      setHeaders: (res, filePath) => {
        res.header('X-Robots-Tag', 'noindex, nofollow');
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.header('Cache-Control', 'public, max-age=31536000, immutable');
        } else {
          res.header('Cache-Control', 'no-cache');
        }
      },
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || (req.method !== 'GET' && req.method !== 'HEAD')) {
        return reply.code(404).send({ error: { code: 'not_found', message: 'Recurso não encontrado.' } });
      }
      reply.header('Cache-Control', 'no-cache');
      reply.header('X-Robots-Tag', 'noindex, nofollow');
      return reply.sendFile('index.html');
    });
  } else {
    app.setNotFoundHandler((_req, reply) =>
      reply.code(404).send({ error: { code: 'not_found', message: 'Recurso não encontrado.' } }),
    );
  }

  return app;
}
