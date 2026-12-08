import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { fmtDay } from '../lib/format';
import { Checkbox, SelectField, TextField } from './ui';

export interface GuaranteeValue {
  applicationIds: string[];
  guaranteeDays: '' | '30' | '45';
  guaranteeStart: string;
}

interface ApprovedOption { applicationId: string; candidateName: string; processTitle: string; approvedOn: string }

/** Data final da garantia (início + dias), em AAAA-MM-DD. */
export function guaranteeEnd(start: string, days: number) {
  const d = new Date(`${start}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Corpo para a API: candidato e garantia (ou nada). */
export function guaranteePayload(v: GuaranteeValue) {
  return {
    applicationIds: v.applicationIds,
    guaranteeDays: v.guaranteeDays ? Number(v.guaranteeDays) : null,
    guaranteeStart: v.guaranteeDays && v.guaranteeStart ? v.guaranteeStart : null,
  };
}

/**
 * Cobrança de candidatos aprovados: escolhe um ou mais candidatos (processos) da empresa e
 * a garantia de 30 ou 45 dias, mostrando início e término.
 */
export function GuaranteeFields({ companyId, value, onChange }: { companyId: string; value: GuaranteeValue; onChange: (v: GuaranteeValue) => void }) {
  const q = useQuery({
    queryKey: ['billing', 'approved', companyId],
    queryFn: () => api.get<{ items: ApprovedOption[] }>(`/api/billing/approved-candidates?companyId=${companyId}`),
    enabled: !!companyId,
  });
  const opts = q.data?.items ?? [];
  const picked = opts.filter((o) => value.applicationIds.includes(o.applicationId));
  // Sugere a data de aprovação mais recente dos escolhidos como início da garantia (pode ser ajustada).
  const suggested = picked.map((o) => o.approvedOn).sort().at(-1);
  useEffect(() => {
    if (suggested && value.guaranteeDays && !value.guaranteeStart) onChange({ ...value, guaranteeStart: suggested });
  }, [suggested, value, onChange]);
  const toggle = (id: string, on: boolean) =>
    onChange({ ...value, applicationIds: on ? [...value.applicationIds, id] : value.applicationIds.filter((x) => x !== id) });
  const end = value.guaranteeDays && value.guaranteeStart ? guaranteeEnd(value.guaranteeStart, Number(value.guaranteeDays)) : null;
  return (
    <fieldset className="stack" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, margin: 0 }}>
      <legend className="small" style={{ fontWeight: 600, padding: '0 4px' }}>Candidatos aprovados e garantia (opcional)</legend>
      <div className="stack" style={{ gap: 4 }}>
        <span className="small" style={{ fontWeight: 600 }}>Candidatos aprovados</span>
        {q.isLoading ? <span className="muted small">Carregando…</span> : opts.length === 0 ? (
          <span className="muted small">Nenhum candidato aprovado nesta empresa ainda.</span>
        ) : (
          <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8, padding: 8 }}>
            {opts.map((o) => (
              <Checkbox key={o.applicationId} label={`${o.candidateName} — ${o.processTitle}`} hint={`Aprovado em ${fmtDay(o.approvedOn)}`}
                checked={value.applicationIds.includes(o.applicationId)} onChange={(e) => toggle(o.applicationId, e.target.checked)} />
            ))}
          </div>
        )}
        <span className="muted small">Marque um ou mais. A cobrança fica ligada aos candidatos e aos processos.</span>
      </div>
      <div className="grid grid-2">
        <SelectField label="Garantia" value={value.guaranteeDays} onChange={(e) => onChange({ ...value, guaranteeDays: e.target.value as GuaranteeValue['guaranteeDays'] })}>
          <option value="">Sem garantia</option>
          <option value="30">30 dias</option>
          <option value="45">45 dias</option>
        </SelectField>
        {value.guaranteeDays && (
          <TextField label="Início da garantia" type="date" value={value.guaranteeStart} onChange={(e) => onChange({ ...value, guaranteeStart: e.target.value })}
            required hint={end ? `Término: ${fmtDay(end)}` : 'Informe a data de início.'} />
        )}
      </div>
    </fieldset>
  );
}
