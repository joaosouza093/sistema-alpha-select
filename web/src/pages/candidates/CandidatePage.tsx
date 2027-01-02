import { useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { AdmissionData, Candidate, DocumentRow, MessageLogRow, Page, ProcessRow, Stage } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import {
  Alert, Button, ConfirmDialog, DecisionBadge, Empty, ErrorState, Loading, Modal, PageHeader, SelectField, StatusBadge,
  Tabs, TextField, usePageTitle, useToast,
} from '../../components/ui';
import { DocumentPreview } from '../../components/DocumentPreview';
import { ParticipationActions, ReleaseCheckbox } from '../../components/ParticipationActions';
import { SendLeadsModal } from '../../components/SendLeadsModal';
import { admissionItems, docTypeLabel, fmtCpf, maritalLabel, sexLabel, docKindLabel, educationLabel, educationStatusLabel, fmtCep, fmtDateTime, fmtDay, fmtMoney, fmtPhone, fmtSize, templateLabel } from '../../lib/format';

type Tab = 'dados' | 'participacoes' | 'documentos';

function fmtAddress(c: Candidate) {
  const street = [c.addressStreet, c.addressNumber].filter(Boolean).join(', ');
  const line1 = [street, c.addressComplement, c.addressDistrict].filter(Boolean).join(' · ');
  const line2 = [c.city, c.state].filter(Boolean).join('/');
  return [line1, line2, c.postalCode ? `CEP ${fmtCep(c.postalCode)}` : null].filter(Boolean).join(' — ');
}

export function CandidatePage() {
  usePageTitle('Candidato');
  const { id } = useParams<{ id: string }>();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('aba') as Tab) || 'dados';
  const q = useQuery({ queryKey: ['candidate', id], queryFn: () => api.get<Candidate>(`/api/candidates/${id}`) });

  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const c = q.data!;

  return (
    <>
      <PageHeader
        breadcrumb={<Link to="/candidatos">Candidatos</Link>}
        title={c.fullName}
        subtitle={c.archivedAt ? <span className="badge">Arquivado em {fmtDateTime(c.archivedAt)}</span> : 'Cadastro interno — não visível aos clientes'}
        actions={<Link to={`/candidatos/${c.id}/editar`} className="btn">Editar cadastro</Link>}
      />
      <Tabs label="Seções do candidato" value={tab} onChange={(t) => setParams({ aba: t }, { replace: true })}
        tabs={[{ id: 'dados', label: 'Dados' }, { id: 'participacoes', label: `Processos (${c.applications.length})` }, { id: 'documentos', label: `Documentos (${c.documents.length})` }]} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'dados' && <DataTab c={c} />}
        {tab === 'participacoes' && <ApplicationsTab c={c} />}
        {tab === 'documentos' && <DocumentsTab c={c} initialApp={params.get('participacao')} />}
      </div>
    </>
  );
}

function DataTab({ c }: { c: Candidate }) {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const toast = useToast();
  const [erase, setErase] = useState(false);
  const [busy, setBusy] = useState(false);

  const toggleArchive = async () => {
    try {
      await api.patch(`/api/candidates/${c.id}`, { expectedVersion: c.version, archived: !c.archivedAt });
      toast.success(c.archivedAt ? 'Cadastro reativado.' : 'Cadastro arquivado (os dados permanecem armazenados).');
      await qc.invalidateQueries({ queryKey: ['candidate', c.id] });
    } catch (e) {
      toast.error(e);
    }
  };
  const doErase = async () => {
    setBusy(true);
    try {
      await api.delete(`/api/candidates/${c.id}`);
      toast.success('Dados do candidato eliminados definitivamente.');
      await qc.invalidateQueries({ queryKey: ['candidates'] });
      nav('/candidatos');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <section className="card">
        <div className="card-body">
          <dl className="dl">
            <dt>Nome</dt><dd>{c.fullName}</dd>
            <dt>E-mail</dt><dd>{c.email ?? '—'}{c.emailOptOutAt && <> <span className="badge">não quer receber e-mails desde {fmtDateTime(c.emailOptOutAt)}</span></>}</dd>
            <dt>Telefone</dt><dd>{fmtPhone(c.phone)}{c.whatsappOptInAt && <> <span className="badge badge-success">aceita WhatsApp desde {fmtDateTime(c.whatsappOptInAt)}</span></>}</dd>
            <dt>Pretensão salarial</dt><dd>{fmtMoney(c.salaryExpectation)}</dd>
            <dt>Observações internas</dt><dd className="pre-wrap">{c.notes || '—'}</dd>
            {c.birthDate && <><dt>Nascimento</dt><dd>{fmtDay(c.birthDate)}</dd></>}
            {c.cpf && <><dt>CPF</dt><dd>{fmtCpf(c.cpf)}</dd></>}
            {(c.city || c.state || c.addressStreet || c.postalCode) && (
              <><dt>Endereço</dt><dd>{fmtAddress(c)}</dd></>
            )}
            {c.desiredRole && <><dt>Cargo / área de interesse</dt><dd>{c.desiredRole}</dd></>}
            {c.linkedinUrl && <><dt>LinkedIn</dt><dd><a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer">{c.linkedinUrl.replace(/^https:\/\/(www\.)?/, '')}</a></dd></>}
            {(c.educationLevel || c.course) && (
              <><dt>Formação</dt><dd>
                {[c.educationLevel && educationLabel[c.educationLevel], c.course, c.institution, c.educationStatus && educationStatusLabel[c.educationStatus]].filter(Boolean).join(' · ')}
              </dd></>
            )}
            {c.tags && c.tags.length > 0 && (
              <><dt>Etiquetas</dt><dd className="row" style={{ gap: 6 }}>{c.tags.map((t) => <span key={t} className="badge badge-brand">{t}</span>)}</dd></>
            )}
            <dt>Cadastrado por</dt>
            <dd>
              {c.source === 'portal' ? 'O próprio candidato, pelo portal de vagas' : c.source === 'importacao' ? `Importado de planilha por ${c.createdByName ?? '—'}` : c.createdByName ?? '—'} em {fmtDateTime(c.createdAt)}
            </dd>
            {c.consentAt && <><dt>Consentimento</dt><dd>Aceitou o aviso de privacidade em {fmtDateTime(c.consentAt)}</dd></>}
            <dt>Última atualização</dt><dd>{fmtDateTime(c.updatedAt)}</dd>
          </dl>
        </div>
      </section>
      <AdmissionPanel candidateId={c.id} documents={c.documents} />
      <MessagesCard candidateId={c.id} />
      <section className="card">
        <div className="card-header"><h2>Ciclo de vida do cadastro</h2></div>
        <div className="card-body stack">
          <p className="muted small">
            Arquivar oculta o cadastro das listagens, mas <strong>não elimina</strong> os dados. A eliminação definitiva (atendimento a solicitação do titular)
            é exclusiva de administradores e remove participações, comentários, histórico, documentos e arquivos.
            A exportação (administradores) gera um arquivo com cadastro, participações, comentários, histórico e a lista de documentos.
          </p>
          <div className="row">
            <Button onClick={toggleArchive}>{c.archivedAt ? 'Reativar cadastro' : 'Arquivar cadastro'}</Button>
            {isAdmin && (
              <a className="btn" href={`/api/candidates/${c.id}/export`} download>
                Exportar dados do titular (JSON)
              </a>
            )}
            {isAdmin && <Button variant="danger" onClick={() => setErase(true)}>Eliminar definitivamente</Button>}
          </div>
        </div>
      </section>
      {erase && (
        <ConfirmDialog title="Eliminar dados do candidato" danger loading={busy} confirmLabel="Eliminar definitivamente" requireText="ELIMINAR"
          message={<Alert kind="warning">Esta ação é irreversível no sistema. Cópias em backups seguem a política de retenção dos backups (ver documentação). O registro de auditoria mantém apenas identificadores.</Alert>}
          onConfirm={doErase} onCancel={() => setErase(false)} />
      )}
    </div>
  );
}

function ApplicationsTab({ c }: { c: Candidate }) {
  const [adding, setAdding] = useState(false);
  const qc = useQueryClient();
  const reload = () => qc.invalidateQueries({ queryKey: ['candidate', c.id] });
  const [sending, setSending] = useState<Candidate['applications'][number] | null>(null);
  const stages = useQuery({ queryKey: ['stages'], queryFn: () => api.get<{ items: Stage[] }>('/api/stages'), staleTime: Infinity });
  const stageName = (id: number) => stages.data?.items.find((s) => s.id === id)?.name ?? '';
  return (
    <section className="card">
      <div className="card-header">
        <h2>Participações em processos seletivos</h2>
        {!c.archivedAt && <Button variant="primary" onClick={() => setAdding(true)}>Incluir em processo</Button>}
      </div>
      {c.applications.length === 0 ? <Empty title="Ainda não participa de processos" /> : (
        <div className="table-wrap">
          <table className="table responsive">
            <thead><tr><th>Processo</th><th>Empresa</th><th>Etapa</th><th>Decisão</th><th>Responsável</th><th>Situação</th><th>Ações</th></tr></thead>
            <tbody>
              {c.applications.map((a) => (
                <tr key={a.id}>
                  <td data-label="Processo"><Link to={`/participacoes/${a.id}`}><strong>{a.processTitle}</strong></Link></td>
                  <td data-label="Empresa">{a.companyName}</td>
                  <td data-label="Etapa">{stageName(a.stageId)}</td>
                  <td data-label="Decisão"><DecisionBadge decision={a.decision} /></td>
                  <td data-label="Responsável">{a.ownerName ?? '—'}</td>
                  <td data-label="Situação">
                    <StatusBadge status={a.processStatus} />{' '}
                    {a.archivedAt && <span className="badge">Arquivada</span>}
                    {!a.archivedAt && a.sentAt && <span className="badge badge-info">Com o cliente</span>}
                  </td>
                  <td data-label="Ações">
                    {a.processStatus === 'em_andamento' && !a.sentAt && !a.archivedAt && a.decision === 'pendente' && (
                      <><Button size="sm" variant="primary" onClick={() => setSending(a)}>Enviar ao cliente</Button>{' '}</>
                    )}
                    {a.processStatus === 'em_andamento' ? (
                      <ParticipationActions applicationId={a.id} version={a.version} archived={!!a.archivedAt}
                        candidateName={c.fullName} processTitle={a.processTitle} onChanged={reload} />
                    ) : <span className="muted small">Processo encerrado</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <AddToProcessModal c={c} onClose={() => setAdding(false)} />}
      {sending && (
        <SendLeadsModal processId={sending.processId} candidates={[{ applicationId: sending.id, name: c.fullName }]}
          onClose={() => setSending(null)} onDone={() => { setSending(null); void reload(); }} />
      )}
    </section>
  );
}

function AddToProcessModal({ c, onClose }: { c: Candidate; onClose: () => void }) {
  const nav = useNavigate();
  const toast = useToast();
  const processes = useQuery({ queryKey: ['processes-active'], queryFn: () => api.get<Page<ProcessRow>>('/api/processes?status=em_andamento&pageSize=100') });
  const [processId, setProcessId] = useState('');
  const [release, setRelease] = useState(true);
  const [busy, setBusy] = useState(false);
  const already = new Set(c.applications.map((a) => a.processId));
  const add = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ id: string; releasedToClient: boolean }>('/api/applications', { candidateId: c.id, processId, releaseToClient: release });
      toast.success(r.releasedToClient ? 'Candidato incluído e já disponível ao cliente, que foi avisado por e-mail.' : 'Candidato incluído no processo (triagem interna).');
      nav(`/participacoes/${r.id}`);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Incluir em processo seletivo" onClose={onClose}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" onClick={add} loading={busy} disabled={!processId}>Incluir</Button></>}>
      {processes.isLoading ? <Loading /> : (
        <div className="stack">
          <SelectField label="Processo em andamento" value={processId} onChange={(e) => setProcessId(e.target.value)}>
            <option value="">Selecione…</option>
            {processes.data?.items.filter((p) => !already.has(p.id)).map((p) => <option key={p.id} value={p.id}>{p.title} — {p.companyName}</option>)}
          </SelectField>
          <ReleaseCheckbox checked={release} onChange={setRelease} />
        </div>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ documentos

function DocumentsTab({ c, initialApp }: { c: Candidate; initialApp: string | null }) {
  const { user, isAdmin, maxUploadMb } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<string>('curriculo');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<DocumentRow | null>(null);
  const [removing, setRemoving] = useState<DocumentRow | null>(null);
  const openApps = c.applications.filter((a) => a.processStatus === 'em_andamento');
  const [appId, setAppId] = useState(initialApp && c.applications.some((a) => a.id === initialApp) ? initialApp : openApps[0]?.id ?? '');
  const links = useQuery({
    queryKey: ['app-docs', appId],
    queryFn: () => api.get<{ items: DocumentRow[] }>(`/api/applications/${appId}/documents`),
    enabled: !!appId,
  });
  const linkMap = new Map((links.data?.items ?? []).map((d) => [d.id, d.sharedWithClient]));

  const doUpload = async () => {
    const f = fileRef.current?.files?.[0];
    if (!f) return;
    if (f.size > maxUploadMb * 1024 * 1024) {
      setUploadError(`O arquivo tem ${fmtSize(f.size)} e o limite é ${maxUploadMb} MB. Reduza ou comprima o arquivo (por exemplo, salvando o PDF em qualidade menor) e envie de novo.`);
      return;
    }
    setUploading(true);
    setUploadError(null);
    const fd = new FormData();
    // Campos antes do arquivo (lidos pelo servidor em streaming).
    if (kind.startsWith('adm:')) {
      fd.append('kind', 'documento');
      fd.append('admissionItem', kind.slice(4));
    } else fd.append('kind', kind);
    fd.append('file', f);
    try {
      await api.post(`/api/candidates/${c.id}/documents`, fd);
      toast.success('Documento enviado.');
      if (fileRef.current) fileRef.current.value = '';
      await qc.invalidateQueries({ queryKey: ['candidate', c.id] });
    } catch (e) {
      setUploadError(e instanceof Error ? e.message : 'Falha no envio.');
    } finally {
      setUploading(false);
    }
  };

  const setLink = async (d: DocumentRow, shared: boolean | null) => {
    try {
      if (shared === null) await api.delete(`/api/applications/${appId}/documents/${d.id}`);
      else await api.put(`/api/applications/${appId}/documents/${d.id}`, { sharedWithClient: shared });
      await qc.invalidateQueries({ queryKey: ['app-docs', appId] });
      toast.success(shared === null ? 'Documento desvinculado.' : shared ? 'Documento compartilhado com o cliente.' : 'Documento vinculado (interno).');
    } catch (e) {
      toast.error(e);
    }
  };

  const doRemove = async () => {
    if (!removing) return;
    try {
      await api.delete(`/api/documents/${removing.id}`);
      toast.success('Documento removido definitivamente.');
      setRemoving(null);
      await qc.invalidateQueries({ queryKey: ['candidate', c.id] });
      await qc.invalidateQueries({ queryKey: ['app-docs'] });
    } catch (e) {
      toast.error(e);
    }
  };

  return (
    <div className="stack">
      <section className="card">
        <div className="card-header"><h2>Enviar documento</h2></div>
        <div className="card-body stack">
          <div className="grid grid-3">
            <SelectField label="Tipo" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              {Object.entries(docKindLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              <optgroup label="Documentos da admissão">
                {admissionItems.map((i) => <option key={i.key} value={`adm:${i.key}`}>{i.label}</option>)}
              </optgroup>
            </SelectField>
            <div className="field" style={{ gridColumn: 'span 2' }}>
              <label htmlFor="file-input">Arquivo</label>
              <input id="file-input" ref={fileRef} type="file" className="input" accept=".pdf,.doc,.docx,.odt,.png,.jpg,.jpeg" aria-describedby="file-hint" />
              <span id="file-hint" className="hint">PDF, DOC, DOCX, ODT, PNG ou JPG, até {maxUploadMb} MB. O conteúdo é conferido no servidor. Não há verificação antivírus nesta versão.</span>
            </div>
          </div>
          {uploadError && <Alert>{uploadError}</Alert>}
          <div className="form-actions"><Button variant="primary" onClick={doUpload} loading={uploading}>Enviar</Button></div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Arquivos do candidato</h2>
          {c.applications.length > 0 && (
            <div style={{ minWidth: 260 }}>
              <SelectField label="Compartilhamento na participação" value={appId} onChange={(e) => setAppId(e.target.value)}>
                {c.applications.map((a) => <option key={a.id} value={a.id}>{a.processTitle} — {a.companyName}</option>)}
              </SelectField>
            </div>
          )}
        </div>
        {c.documents.length === 0 ? <Empty title="Nenhum documento enviado" /> : (
          <div className="table-wrap">
            <table className="table responsive">
              <thead><tr><th>Arquivo</th><th>Tipo</th><th>Tamanho</th><th>Enviado</th>{appId && <th>Nesta participação</th>}<th className="actions">Ações</th></tr></thead>
              <tbody>
                {c.documents.map((d) => {
                  const state = linkMap.has(d.id) ? (linkMap.get(d.id) ? 'shared' : 'linked') : 'none';
                  const appOpen = c.applications.find((a) => a.id === appId)?.processStatus === 'em_andamento';
                  return (
                    <tr key={d.id}>
                      <td data-label="Arquivo">{d.name}</td>
                      <td data-label="Tipo">{docTypeLabel(d)}</td>
                      <td data-label="Tamanho">{fmtSize(d.size)}</td>
                      <td data-label="Enviado">{fmtDateTime(d.createdAt)}<span className="muted small" style={{ display: 'block' }}>{d.uploadedByName ?? (d.admissionItem ? 'Pelo candidato' : '')}</span></td>
                      {appId && (
                        <td data-label="Nesta participação">
                          {state === 'shared' ? <span className="badge badge-shared">Compartilhado com o cliente</span> : state === 'linked' ? <span className="badge badge-internal">Vinculado (interno)</span> : <span className="badge">Não vinculado</span>}
                          {appOpen && (
                            <div className="row" style={{ marginTop: 6, gap: 4 }}>
                              {state !== 'shared' && <Button size="sm" onClick={() => setLink(d, true)}>Compartilhar</Button>}
                              {state === 'none' && <Button size="sm" onClick={() => setLink(d, false)}>Vincular interno</Button>}
                              {state === 'shared' && <Button size="sm" onClick={() => setLink(d, false)}>Parar de compartilhar</Button>}
                              {state !== 'none' && <Button size="sm" variant="ghost" onClick={() => setLink(d, null)}>Desvincular</Button>}
                            </div>
                          )}
                        </td>
                      )}
                      <td className="actions">
                        <Button size="sm" onClick={() => setPreview(d)}>Visualizar</Button>{' '}
                        <a className="btn btn-sm" href={`/api/documents/${d.id}/content?download=1`}>Baixar</a>
                        {(isAdmin || d.uploadedBy === user?.id) && <>{' '}<Button size="sm" variant="danger" onClick={() => setRemoving(d)}>Remover</Button></>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {preview && <DocumentPreview doc={preview} onClose={() => setPreview(null)} />}
      {removing && (
        <ConfirmDialog title="Remover documento" danger confirmLabel="Remover definitivamente"
          message={<>Remover <strong>{removing.name}</strong>? O arquivo é apagado do armazenamento e deixa de estar disponível em todas as participações.</>}
          onConfirm={doRemove} onCancel={() => setRemoving(null)} />
      )}
    </div>
  );
}

/** E-mails automáticos enviados ao candidato (sem o conteúdo). */
function MessagesCard({ candidateId }: { candidateId: string }) {
  const q = useQuery({
    queryKey: ['message-log', 'candidate', candidateId],
    queryFn: () => api.get<Page<MessageLogRow>>(`/api/message-log?candidateId=${candidateId}&pageSize=20`),
  });
  return (
    <section className="card">
      <div className="card-header"><h2>Mensagens enviadas</h2></div>
      <div className="card-body">
        {q.isLoading ? <Loading /> : q.isError ? <ErrorState error={q.error} /> : q.data!.items.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Nenhum e-mail automático enviado.</p>
        ) : (
          <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0, gap: 6 }}>
            {q.data!.items.map((m) => (
              <li key={m.id}>
                {fmtDateTime(m.sentAt)} · <strong>{templateLabel[m.templateKey] ?? m.templateKey}</strong> · {m.subject}{' '}
                {m.ok ? <span className="badge badge-success">enviado</span> : <span className="badge badge-danger">{m.error ?? 'falhou'}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Admissão: dados pessoais (só a equipe Alpha vê) e documentos anexados pelo candidato (liberados ao cliente). */
function AdmissionPanel({ candidateId, documents }: { candidateId: string; documents: DocumentRow[] }) {
  const toast = useToast();
  const q = useQuery({
    queryKey: ['admission', candidateId],
    queryFn: () => api.get<{ approved: boolean; hasEmail: boolean; data: AdmissionData | null }>(`/api/candidates/${candidateId}/admission`),
  });
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (q.isLoading || q.isError || !q.data) return null;
  const { approved, hasEmail, data: d } = q.data;
  const makeLink = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ link: string; emailed: boolean }>(`/api/candidates/${candidateId}/admission-link`);
      setLink(r.link);
      try {
        await navigator.clipboard.writeText(r.link);
      } catch {
        /* sem permissão de área de transferência: o link aparece na tela */
      }
      toast.success(r.emailed ? 'Link enviado por e-mail ao candidato e copiado.' : 'Link gerado e copiado. Envie ao candidato (vale por 7 dias).');
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  const row = (label: string, value: ReactNode) => <><dt>{label}</dt><dd>{value || '—'}</dd></>;
  const linkBlock = hasEmail ? (
    <>
      <div className="row">
        <Button size="sm" loading={busy} onClick={makeLink}>Gerar link de admissão</Button>
        <span className="muted small">Pelo link o candidato preenche os dados e anexa os documentos. É enviado por e-mail (se configurado) e copiado para você mandar pelo WhatsApp.</span>
      </div>
      {link && <TextField label="Link de admissão (vale por 7 dias)" value={link} readOnly onFocus={(e) => e.currentTarget.select()} />}
    </>
  ) : <p className="muted small" style={{ margin: 0 }}>Cadastre o e-mail do candidato para gerar o link de admissão.</p>;
  const byItem = new Map<string, number>();
  for (const doc of documents) if (doc.admissionItem) byItem.set(doc.admissionItem, (byItem.get(doc.admissionItem) ?? 0) + 1);
  const required = admissionItems.filter((i) => !('optional' in i));
  const requiredDone = required.filter((i) => byItem.has(i.key)).length;
  const docsBlock = (
    <div className="stack" style={{ gap: 6 }}>
      <h3 style={{ margin: 0, fontSize: '1rem' }}>Documentos da admissão · {requiredDone} de {required.length} obrigatórios</h3>
      <ul className="admission-checklist">
        {admissionItems.map((i) => {
          const n = byItem.get(i.key) ?? 0;
          return (
            <li key={i.key}>
              {n ? <span className="badge badge-success">Enviado{n > 1 ? ` (${n})` : ''}</span>
                : 'optional' in i ? <span className="badge">Se tiver</span> : <span className="badge badge-warning">Falta</span>}
              {' '}{i.label}
            </li>
          );
        })}
      </ul>
      <p className="muted small" style={{ margin: 0 }}>Os arquivos aparecem na aba Documentos e já ficam liberados ao cliente na participação aprovada.</p>
    </div>
  );
  return (
    <section className="card">
      <div className="card-header"><h2>Admissão</h2></div>
      <div className="card-body stack">
        {!approved ? (
          <p className="muted" style={{ margin: 0 }}>O formulário é liberado ao candidato quando ele é aprovado na triagem da Alpha Select (ou aprovado pelo cliente).</p>
        ) : !d ? (
          <>
            <p style={{ margin: 0 }}>Candidato aprovado. Aguardando o preenchimento dos dados pessoais.</p>
            {linkBlock}
            {docsBlock}
          </>
        ) : (
          <>
            <dl className="dl">
              {row('Nome completo', d.fullName)}
              {row('Data de nascimento', fmtDay(d.birthDate))}
              {row('Sexo', sexLabel[d.sex])}
              {row('Estado civil', maritalLabel[d.maritalStatus])}
              {row('Nacionalidade', d.nationality)}
              {row('Naturalidade', `${d.birthplaceCity}/${d.birthplaceState}`)}
              {row('CPF', fmtCpf(d.cpf))}
              {row('RG', `${d.rg} · ${d.rgIssuer}/${d.rgState} · emitido em ${fmtDay(d.rgIssueDate)}`)}
              {row('Endereço completo', d.address)}
              {row('Telefone celular', fmtPhone(d.mobilePhone))}
              {row('Nome da mãe', d.motherName)}
              {row('Nome do pai', d.fatherName)}
              {row('Termo LGPD', `Aceito em ${fmtDateTime(d.consentAt)}`)}
            </dl>
            <p className="muted small" style={{ margin: 0 }}>Dados pessoais enviados pelo candidato em {fmtDateTime(d.submittedAt)}{d.updatedAt !== d.submittedAt ? `, atualizados em ${fmtDateTime(d.updatedAt)}` : ''}. Visíveis somente à equipe da Alpha Select.</p>
            {docsBlock}
            {linkBlock}
          </>
        )}
      </div>
    </section>
  );
}
