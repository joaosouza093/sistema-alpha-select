import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, qs } from '../api/client';
import type { CandidateRow, Page } from '../api/types';
import { fmtPhone } from '../lib/format';
import { Button, Checkbox, ConfirmDialog, Loading, Modal, TextField, useToast } from './ui';

/** Na inclusão: já disponibilizar ao cliente (padrão pedido pela Alpha Select em 29/11/2026). */
export function ReleaseCheckbox({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <Checkbox label="Disponibilizar ao cliente agora" checked={checked} onChange={(e) => onChange(e.target.checked)}
      hint="O cliente passa a ver o candidato com telefone, e-mail, pretensão salarial e todos os arquivos (inclusive os que forem anexados depois) e recebe um aviso por e-mail. Desmarque para deixar só na triagem interna." />
  );
}

/**
 * Ações da equipe Alpha Select sobre uma participação: arquivar/reativar,
 * substituir o candidato e remover. Afetam só esta participação; o cadastro
 * do candidato e as outras vagas ficam como estão.
 */
export function ParticipationActions({ applicationId, version, archived, candidateName, processTitle, onChanged, onRemoved }: {
  applicationId: string;
  version: number;
  archived: boolean;
  candidateName: string;
  processTitle: string;
  onChanged: () => Promise<unknown> | void;
  onRemoved?: () => void;
}) {
  const toast = useToast();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [replacing, setReplacing] = useState(false);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ['board'] });
    await onChanged();
  };
  const archive = async () => {
    setBusy(true);
    try {
      await api.post(`/api/applications/${applicationId}/archive`, { archived: !archived, expectedVersion: version });
      toast.success(archived ? 'Participação reativada.' : 'Participação arquivada: saiu do quadro do cliente e o histórico foi mantido.');
      await refresh();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/api/applications/${applicationId}`);
      toast.success('Participação removida. O cadastro do candidato foi mantido.');
      setRemoving(false);
      await qc.invalidateQueries({ queryKey: ['board'] });
      if (onRemoved) onRemoved();
      else await onChanged();
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="row" style={{ gap: 6 }}>
      <Button size="sm" loading={busy && !removing} onClick={archive}>{archived ? 'Reativar' : 'Arquivar'}</Button>
      {!archived && <Button size="sm" onClick={() => setReplacing(true)}>Substituir</Button>}
      <Button size="sm" variant="danger" onClick={() => setRemoving(true)}>Remover</Button>
      {removing && (
        <ConfirmDialog title="Remover do processo" danger loading={busy} confirmLabel="Remover"
          message={<>Remover <strong>{candidateName}</strong> do processo <strong>{processTitle}</strong>? Etapas, comentários e entrevistas
            desta participação são apagados. O cadastro do candidato e as outras vagas dele continuam.
            Para só tirar do quadro e guardar o histórico, use <strong>Arquivar</strong>.</>}
          onConfirm={remove} onCancel={() => setRemoving(false)} />
      )}
      {replacing && (
        <ReplaceModal applicationId={applicationId} version={version} candidateName={candidateName} onClose={() => setReplacing(false)}
          onDone={async (id) => { setReplacing(false); await refresh(); nav(`/participacoes/${id}`); }} />
      )}
    </span>
  );
}

function ReplaceModal({ applicationId, version, candidateName, onClose, onDone }: {
  applicationId: string; version: number; candidateName: string; onClose: () => void; onDone: (newId: string) => Promise<void>;
}) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const list = useQuery({
    queryKey: ['candidates-pick', q],
    queryFn: () => api.get<Page<CandidateRow>>(`/api/candidates${qs({ q, pageSize: 10 })}`),
    placeholderData: (p) => p,
  });
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ id: string; releasedToClient: boolean }>(`/api/applications/${applicationId}/replace`, { candidateId: selected, expectedVersion: version });
      toast.success(r.releasedToClient ? 'Candidato substituído e já disponível ao cliente.' : 'Candidato substituído.');
      await onDone(r.id);
    } catch (e) {
      toast.error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`Substituir ${candidateName}`} size="lg" onClose={onClose}
      footer={<><Button onClick={onClose}>Cancelar</Button><Button variant="primary" loading={busy} disabled={!selected} onClick={save}>Substituir</Button></>}>
      <div className="stack">
        <p className="muted small" style={{ margin: 0 }}>
          {candidateName} é arquivado(a) neste processo (o histórico fica guardado) e o candidato escolhido entra no lugar.
          Se {candidateName} já estava com o cliente, o novo candidato também fica disponível a ele, com contato, pretensão e arquivos.
        </p>
        <TextField label="Buscar candidato (nome, e-mail ou telefone)" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        {list.isLoading ? <Loading /> : (
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend className="sr-only">Selecione o novo candidato</legend>
            <div className="stack" style={{ gap: 6 }}>
              {list.data?.items.length === 0 && <p className="muted">Nenhum candidato encontrado.</p>}
              {list.data?.items.map((c) => (
                <label key={c.id} className="radio-card">
                  <input type="radio" name="novo" value={c.id} checked={selected === c.id} onChange={() => setSelected(c.id)} />
                  <span><strong>{c.fullName}</strong><span className="muted small" style={{ display: 'block' }}>{c.email ?? 'sem e-mail'} · {fmtPhone(c.phone)}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}
