import { useState } from 'react';
import type { ProfileValues } from './ProfileFields';
import { SelectField, TextField } from './ui';
import { UFS } from '../lib/format';

export const maskCep = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

/** Endereço antigo em partes → uma linha só (pedido de dez/2026). */
export const fullAddress = (p: ProfileValues) =>
  [p.addressStreet, p.addressNumber, p.addressComplement, p.addressDistrict].map((x) => x.trim()).filter(Boolean).join(', ');

/** Perfil com o endereço numa linha só (rua/número/complemento/bairro juntos em addressStreet). */
export const withFullAddress = (p: ProfileValues): ProfileValues =>
  ({ ...p, addressStreet: fullAddress(p), addressNumber: '', addressComplement: '', addressDistrict: '' });

/**
 * CEP + "Endereço completo" numa linha. Cidade e UF vêm pelo CEP (ViaCEP);
 * se o CEP não for encontrado, os campos aparecem para preencher.
 */
export function AddressBlock({ value, onChange, errors = {}, required = false }: {
  value: ProfileValues;
  onChange: (fn: (p: ProfileValues) => ProfileValues) => void;
  errors?: Record<string, string>;
  required?: boolean;
}) {
  const [lookup, setLookup] = useState<'idle' | 'ok' | 'fail'>('idle');
  const onCep = async (raw: string) => {
    const cep = maskCep(raw);
    onChange((p) => ({ ...p, postalCode: cep }));
    const d = cep.replace(/\D/g, '');
    if (d.length !== 8) return setLookup('idle');
    try {
      const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
      const j = (await r.json()) as { erro?: boolean; localidade?: string; uf?: string; logradouro?: string; bairro?: string };
      if (!r.ok || j.erro || !j.localidade) throw new Error('não encontrado');
      onChange((p) => ({
        ...p, city: j.localidade ?? p.city, state: j.uf ?? p.state,
        addressStreet: p.addressStreet.trim() ? p.addressStreet : [j.logradouro, j.bairro].filter(Boolean).join(', '),
      }));
      setLookup('ok');
    } catch {
      setLookup('fail');
    }
  };
  // Cidade/UF à mão: CEP não encontrado, ou cadastro antigo com cidade e sem CEP.
  const manual = lookup === 'fail' || (lookup === 'idle' && !value.postalCode && (!!value.city || !!value.state));
  const missingCity = required && !!value.postalCode && (!value.city || !value.state) && lookup !== 'idle';
  return (
    <>
      <div className="grid grid-3">
        <TextField label="CEP" value={value.postalCode} onChange={(e) => void onCep(e.target.value)} inputMode="numeric" maxLength={9}
          required={required} error={errors.postalCode} autoComplete="postal-code"
          hint={lookup === 'fail' ? 'CEP não encontrado: informe cidade e UF abaixo.'
            : value.city ? [value.city, value.state].filter(Boolean).join('/') : 'A cidade e a UF vêm pelo CEP.'} />
        <div style={{ gridColumn: 'span 2' }}>
          <TextField label="Endereço completo" value={value.addressStreet} onChange={(e) => onChange((p) => ({ ...p, addressStreet: e.target.value }))}
            maxLength={300} required={required} error={errors.addressStreet} placeholder="Rua, número, complemento e bairro" autoComplete="street-address" />
        </div>
      </div>
      {(manual || missingCity || errors.city || errors.state) && (
        <div className="grid grid-3">
          <TextField label="Cidade" value={value.city} onChange={(e) => onChange((p) => ({ ...p, city: e.target.value }))} maxLength={120}
            required={required} error={errors.city} autoComplete="address-level2" />
          <SelectField label="UF" value={value.state} onChange={(e) => onChange((p) => ({ ...p, state: e.target.value }))} required={required} error={errors.state}>
            <option value="">Selecione</option>
            {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
          </SelectField>
        </div>
      )}
    </>
  );
}
