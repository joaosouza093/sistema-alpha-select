import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { Board, BoardCard, Reason } from '../../api/types';
import { api } from '../../api/client';
import { Button, ConfirmDialog, DecisionBadge, Empty, Modal, SelectField, TextArea, useToast } from '../../components/ui';
import { SendLeadsModal } from '../../components/SendLeadsModal';
import { useAuth } from '../../auth/AuthContext';
import { reasonLabel } from '../../lib/format';

/** "34 anos · Campinas/SP" para visualização rápida. */
const ageRegion = (c: BoardCard) =>
  [c.candidateAge != null ? `${c.candidateAge} anos` : null, [c.candidateCity, c.candidateState].filter(Boolean).join('/') || null]
    .filter(Boolean).join(' · ');

/**
 * Candidatos do processo em lista, sem colunas de etapa nem arrastar (pedidos
 * de 29/11 e dez/2026). Cliente: Visualizar, Aprovar e Reprovar. Equipe Alpha:
 * também envia ao cliente os que ainda não foram e registra a decisão.
 */
export function BoardView({ board }: { board: Board }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { isAlpha } = useAuth();
  const { process, cards } = board;
  const open = process.status === 'em_andamento';
  const canDecide = process.permissions.canDecide && open;
  const canSend = isAlpha && process.permissions.canMoveStage && open;
  const [approving, setApproving] = useState<BoardCard | null>(null);
  const [refusing, setRefusing] = useState<BoardCard | null>(null);
  const [reason, setReason] = useState<Reason | ''>('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState<BoardCard[] | null>(null);

  const decide = async (c: BoardCard, decision: 'aprovado' | 'reprovado') => {
    setBusy(true);
    try {
      await api.post(`/api/applications/${c.id}/decision`, { decision, expectedVersion: c.version, reason: decision === 'reprovado' ? reason : undefined });
      if (comment.trim()) await api.post(`/api/applications/${c.id}/comments`, { body: comment.trim(), visibility: 'shared' }).catch(() => undefined);
      toast.success(decision === 'aprovado'
        ? `${c.candidateName} aprovado(a).${isAlpha ? '' : ' A Alpha Select foi avisada.'}`
        : 'Retorno registrado: não aprovado.');
      setApproving(null);
      setRefusing(null);
      setReason('');
      setComment('');
      await qc.invalidateQueries({ queryKey: ['board', process.id] });
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  if (cards.length === 0) {
    return (
      <div className="card">
        <Empty title={isAlpha ? 'Nenhum candidato neste processo' : 'Nenhum candidato para avaliar ainda'}>
          {isAlpha
            ? 'Use “Incluir candidato” para adicionar participantes.'
            : 'Os candidatos aparecem aqui assim que a Alpha Select os disponibilizar. Você também recebe um aviso por e-mail.'}
        </Empty>
      </div>
    );
  }

  const notSent = isAlpha ? cards.filter((c) => !c.sentAt && c.decision === 'pendente') : [];
  const pending = cards.filter((c) => c.decision === 'pendente' && !notSent.includes(c));
  const done = cards.filter((c) => c.decision !== 'pendente');
  const row = (c: BoardCard) => (
    <article key={c.id} className="kcard client-card" aria-label={`Candidato ${c.candidateName}`}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div className="row" style={{ alignItems: 'flex-start', gap: 8 }}>
          {canSend && notSent.includes(c) && (
            <input type="checkbox" aria-label={`Selecionar ${c.candidateName} para envio`} checked={selected.has(c.id)} onChange={() => toggle(c.id)}
              style={{ marginTop: 4 }} />
          )}
          <div>
            <Link to={`/participacoes/${c.id}`} className="kcard-title">{c.candidateName}</Link>
            {ageRegion(c) && <div className="muted small">{ageRegion(c)}</div>}
            <div className="row" style={{ gap: 4, marginTop: 4 }}>
              <DecisionBadge decision={c.decision} />
              {c.source === 'portal' && <span className="badge badge-brand">Portal</span>}
              {c.screeningFailed && <span className="badge badge-warning" title="Respondeu diferente do exigido em pergunta eliminatória">Não atende requisito</span>}
              <span className="muted small">{c.documentCount} {c.documentCount === 1 ? 'arquivo' : 'arquivos'} · {c.commentCount} {c.commentCount === 1 ? 'comentário' : 'comentários'}</span>
            </div>
            {c.decisionReason && <div className="kcard-meta"><span>Motivo: {reasonLabel[c.decisionReason]}</span></div>}
          </div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <Link className="btn btn-sm" to={`/participacoes/${c.id}`}>Visualizar</Link>
          {canSend && notSent.includes(c) && <Button size="sm" onClick={() => setSending([c])}>Enviar ao cliente</Button>}
          {canDecide && c.decision === 'pendente' && (
            <>
              <Button size="sm" variant="primary" onClick={() => setApproving(c)}>Aprovar</Button>
              <Button size="sm" variant="danger" onClick={() => setRefusing(c)}>Reprovar</Button>
            </>
          )}
        </div>
      </div>
    </article>
  );
  return (
    <>
      {notSent.length > 0 && (
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="card-header">
            <h2>Ainda não enviados ao cliente ({notSent.length})</h2>
            {canSend && (
              <Button variant="primary" size="sm" disabled={selected.size === 0} onClick={() => setSending(notSent.filter((c) => selected.has(c.id)))}>
                Enviar selecionados ({selected.size})
              </Button>
            )}
          </div>
          <div className="card-body stack" style={{ gap: 8 }}>{notSent.map(row)}</div>
        </section>
      )}
      <section className="card">
        <div className="card-header"><h2>{isAlpha ? 'Com o cliente, aguardando retorno' : 'Para avaliar'} ({pending.length})</h2></div>
        <div className="card-body stack" style={{ gap: 8 }}>
          {pending.length === 0 ? <p className="muted" style={{ margin: 0 }}>Nenhum candidato aguardando retorno.</p> : pending.map(row)}
        </div>
      </section>
      {done.length > 0 && (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="card-header"><h2>Já avaliados ({done.length})</h2></div>
          <div className="card-body stack" style={{ gap: 8 }}>{done.map(row)}</div>
        </section>
      )}
      {sending && (
        <SendLeadsModal processId={process.id} candidates={sending.map((c) => ({ applicationId: c.id, name: c.candidateName }))}
          onClose={() => setSending(null)} onDone={() => { setSending(null); setSelected(new Set()); }} />
      )}
      {approving && (
        <ConfirmDialog title="Aprovar candidato" loading={busy} confirmLabel="Aprovar"
          message={<div className="stack">
            <span>Aprovar <strong>{approving.candidateName}</strong>?{isAlpha ? '' : ' A Alpha Select é avisada e segue com a admissão.'}</span>
            <TextArea label={isAlpha ? 'Comentário (opcional)' : 'Comentário para a Alpha Select (opcional)'} value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={5000} />
          </div>}
          onConfirm={() => void decide(approving, 'aprovado')} onCancel={() => { setApproving(null); setComment(''); }} />
      )}
      {refusing && (
        <Modal title={`Reprovar ${refusing.candidateName}`} onClose={() => { setRefusing(null); setReason(''); setComment(''); }}
          footer={<><Button onClick={() => { setRefusing(null); setReason(''); setComment(''); }}>Cancelar</Button>
            <Button variant="danger" loading={busy} disabled={!reason} onClick={() => void decide(refusing, 'reprovado')}>Reprovar</Button></>}>
          <div className="stack">
            <SelectField label="Motivo" value={reason} onChange={(e) => setReason(e.target.value as Reason)} required>
              <option value="">Escolha o motivo</option>
              {Object.entries(reasonLabel).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </SelectField>
            <TextArea label={isAlpha ? 'Comentário (opcional)' : 'Comentário para a Alpha Select (opcional)'} value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={5000} />
          </div>
        </Modal>
      )}
    </>
  );
}
