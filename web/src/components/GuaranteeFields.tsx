import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import { fmtDay } from '../lib/format';
import { SelectField, TextField } from './ui';

export interface GuaranteeValue {
  applicationId: string;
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
    applicationId: v.applicationId || null,
    guaranteeDays: v.guaranteeDays ? Number(v.guaranteeDays) : null,
    guaranteeStart: v.guaranteeDays && v.guaranteeStart ? v.guaranteeStart : null,
  };
}

/**
 * Cobrança do candidato aprovado: escolhe o candidato (processo) da empresa e
 * a garantia de 30 ou 45 dias, mostrando início e término.
 */
export function GuaranteeFields({ companyId, value, onChange }: { companyId: string; value: GuaranteeValue; onChange: (v: GuaranteeValue) => void }) {
  const q = useQuery({
    queryKey: ['billing', 'approved', companyId],
    queryFn: () => api.get<{ items: ApprovedOption[] }>(`/api/billing/approved-candidates?companyId=${companyId}`),
    enabled: !!companyId,
  });
  const opts = q.data?.items ?? [];
  const picked = opts.find((o) => o.applicationId === value.applicationId);
  // Sugere a data da aprovação como início da garantia (pode ser ajustada).
  useEffect(() => {
    if (picked && value.guaranteeDays && !value.guaranteeStart) onChange({ ...value, guaranteeStart: picked.approvedOn });
  }, [picked, value, onChange]);
  const end = value.guaranteeDays && value.guaranteeStart ? guaranteeEnd(value.guaranteeStart, Number(value.guaranteeDays)) : null;
  return (
    <fieldset className="stack" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, margin: 0 }}>
      <legend className="small" style={{ fontWeight: 600, padding: '0 4px' }}>Candidato aprovado e garantia (opcional)</legend>
      <SelectField label="Candidato aprovado" value={value.applicationId} disabled={q.isLoading}
        onChange={(e) => onChange({ ...value, applicationId: e.target.value })}
        hint={opts.length === 0 && !q.isLoading ? 'Nenhum candidato aprovado nesta empresa ainda.' : 'A cobrança fica ligada ao candidato e ao processo.'}>
        <option value="">Nenhum</option>
        {opts.map((o) => <option key={o.applicationId} value={o.applicationId}>{o.candidateName} — {o.processTitle} (aprovado em {fmtDay(o.approvedOn)})</option>)}
      </SelectField>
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
