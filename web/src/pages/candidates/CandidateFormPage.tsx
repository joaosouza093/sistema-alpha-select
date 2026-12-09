import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../../api/client';
import type { Candidate } from '../../api/types';
import { emptyProfile, profileFrom, profilePayload, type ProfileValues } from '../../components/ProfileFields';
import { Alert, Button, ErrorState, Loading, PageHeader, SelectField, TextArea, TextField, fieldErrors, usePageTitle, useToast } from '../../components/ui';
import { UFS, fmtCpf } from '../../lib/format';

const maskCep = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
};

/** Endereço antigo em partes → uma linha só (o cadastro interno usa endereço completo). */
const fullAddress = (p: ProfileValues) =>
  [p.addressStreet, p.addressNumber, p.addressComplement, p.addressDistrict].map((x) => x.trim()).filter(Boolean).join(', ');

interface Dup {
  matches: { id: string; fullName: string; email: string | null; phone: string | null }[];
  hiddenCount: number;
}

export function CandidateFormPage() {
  const { id } = useParams<{ id: string }>();
  const editing = !!id;
  usePageTitle(editing ? 'Editar candidato' : 'Cadastrar candidato');
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const existing = useQuery({ queryKey: ['candidate', id], queryFn: () => api.get<Candidate>(`/api/candidates/${id}`), enabled: editing });

  const [fullName, setFullName] = useState('');
  const [cpf, setCpf] = useState('');
  const [cityFromCep, setCityFromCep] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [phone, setPhone] = useState('');
  const [salary, setSalary] = useState('');
  const [notes, setNotes] = useState('');
  const [profile, setProfile] = useState<ProfileValues>(emptyProfile);
  const [tags, setTags] = useState('');
  const tagList = useQuery({ queryKey: ['candidate-tags'], queryFn: () => api.get<{ items: { tag: string; count: number }[] }>('/api/candidates/tags') });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dup, setDup] = useState<Dup | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const c = existing.data;
    if (!c) return;
    setFullName(c.fullName);
    setCpf(c.cpf ? fmtCpf(c.cpf) : '');
    setPhone(c.phone ?? '');
    setSalary(c.salaryExpectation !== null ? String(c.salaryExpectation).replace('.', ',') : '');
    setNotes(c.notes ?? '');
    const p = profileFrom(c);
    setProfile({ ...p, addressStreet: fullAddress(p), addressNumber: '', addressComplement: '', addressDistrict: '' });
    setTags((c.tags ?? []).join(', '));
  }, [existing.data]);

  // Cidade e UF pelo CEP (ViaCEP); se não achar, os campos aparecem para preencher.
  const onCep = async (raw: string) => {
    const cep = maskCep(raw);
    setProfile((p) => ({ ...p, postalCode: cep }));
    const d = cep.replace(/\D/g, '');
    if (d.length !== 8) return setCityFromCep('idle');
    try {
      const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
      const j = (await r.json()) as { erro?: boolean; localidade?: string; uf?: string; logradouro?: string; bairro?: string };
      if (!r.ok || j.erro || !j.localidade) throw new Error('não encontrado');
      setProfile((p) => ({
        ...p, city: j.localidade ?? p.city, state: j.uf ?? p.state,
        addressStreet: p.addressStreet.trim() ? p.addressStreet : [j.logradouro, j.bairro].filter(Boolean).join(', '),
      }));
      setCityFromCep('ok');
    } catch {
      setCityFromCep('fail');
    }
  };

  // Verificação antecipada de duplicidade (não bloqueia o cadastro).
  const checkDup = async () => {
    if (!phone) return setDup(null);
    try {
      const r = await api.post<Dup>('/api/candidates/check-duplicates', { email: null, phone: phone || null, excludeId: id ?? null });
      setDup(r.matches.length || r.hiddenCount ? r : null);
    } catch {
      /* validação completa ocorre ao salvar */
    }
  };

  const submit = async (e: FormEvent, confirmDuplicate = false) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    // Cadastro interno simplificado (pedido de dez/2026): sem e-mail e sem formação; endereço numa linha.
    const { educationLevel: _a, educationStatus: _b, course: _c, institution: _d, ...rest } = profilePayload(profile);
    const payload = {
      fullName, phone: phone || null, salaryExpectation: salary || null, notes: notes || null, cpf: cpf || null,
      ...rest, addressNumber: null, addressComplement: null, addressDistrict: null,
      tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
    };
    try {
      if (editing) {
        await api.patch(`/api/candidates/${id}`, { ...payload, expectedVersion: existing.data!.version });
        await qc.invalidateQueries({ queryKey: ['candidate', id] });
        toast.success('Cadastro atualizado.');
        nav(`/candidatos/${id}`);
      } else {
        const r = await api.post<{ id: string }>('/api/candidates', { ...payload, confirmDuplicate });
        toast.success('Candidato cadastrado.');
        nav(`/candidatos/${r.id}?aba=documentos`);
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'possible_duplicate') {
        setDup(err.details as Dup);
      } else {
        setErrors(fieldErrors(err));
        toast.error(err);
      }
    } finally {
      setBusy(false);
    }
  };

  if (editing && existing.isLoading) return <Loading />;
  if (editing && existing.isError) return <ErrorState error={existing.error} />;

  return (
    <>
      <PageHeader breadcrumb={<Link to="/candidatos">Candidatos</Link>} title={editing ? 'Editar candidato' : 'Cadastrar candidato'}
        subtitle="Colete apenas os dados necessários ao processo seletivo." />
      <form className="card" onSubmit={(e) => submit(e)} noValidate>
        <div className="card-body stack">
          <TextField label="Nome completo" value={fullName} onChange={(e) => setFullName(e.target.value)} error={errors.fullName} maxLength={160} required autoComplete="off" />
          <div className="grid grid-3">
            <TextField label="Telefone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} onBlur={checkDup} error={errors.phone} hint="Ex.: (11) 91234-5678" autoComplete="off" />
            <TextField label="Data de nascimento" type="date" value={profile.birthDate} onChange={(e) => setProfile({ ...profile, birthDate: e.target.value })}
              max={new Date().toISOString().slice(0, 10)} min="1900-01-01" error={errors.birthDate} />
            <TextField label="CPF" value={cpf} onChange={(e) => setCpf(e.target.value)} inputMode="numeric" maxLength={14} error={errors.cpf} placeholder="000.000.000-00" autoComplete="off" />
          </div>
          <div className="grid grid-3">
            <TextField label="CEP" value={profile.postalCode} onChange={(e) => void onCep(e.target.value)} inputMode="numeric" maxLength={9} error={errors.postalCode}
              hint={cityFromCep === 'fail' ? 'CEP não encontrado: informe cidade e UF abaixo.'
                : profile.city ? [profile.city, profile.state].filter(Boolean).join('/') : 'A cidade e a UF vêm pelo CEP.'} />
            <div style={{ gridColumn: 'span 2' }}>
              <TextField label="Endereço completo" value={profile.addressStreet} onChange={(e) => setProfile({ ...profile, addressStreet: e.target.value })}
                maxLength={300} error={errors.addressStreet} placeholder="Rua, número, complemento e bairro" />
            </div>
          </div>
          {(cityFromCep === 'fail' || (cityFromCep === 'idle' && (profile.city || profile.state) && !profile.postalCode)) && (
            <div className="grid grid-3">
              <TextField label="Cidade" value={profile.city} onChange={(e) => setProfile({ ...profile, city: e.target.value })} maxLength={120} error={errors.city} />
              <SelectField label="UF" value={profile.state} onChange={(e) => setProfile({ ...profile, state: e.target.value })} error={errors.state}>
                <option value="">Selecione</option>
                {UFS.map((u) => <option key={u} value={u}>{u}</option>)}
              </SelectField>
            </div>
          )}
          <div className="grid grid-3">
            <TextField label="Pretensão salarial (R$)" inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} error={errors.salaryExpectation} hint="Ex.: 7.500,00" autoComplete="off" />
            <TextField label="Cargo / Área de interesse" value={profile.desiredRole} onChange={(e) => setProfile({ ...profile, desiredRole: e.target.value })} maxLength={120} error={errors.desiredRole} />
            <TextField label="LinkedIn" value={profile.linkedinUrl} onChange={(e) => setProfile({ ...profile, linkedinUrl: e.target.value })} maxLength={300}
              placeholder="linkedin.com/in/perfil" error={errors.linkedinUrl} />
          </div>
          <TextField label="Etiquetas" value={tags} onChange={(e) => setTags(e.target.value)} list="tag-suggestions" error={errors.tags}
            hint="Separe por vírgula. Ex.: inglês fluente, react, liderança. Servem para filtrar o banco de talentos." />
          <datalist id="tag-suggestions">{tagList.data?.items.map((t) => <option key={t.tag} value={t.tag} />)}</datalist>
          <TextArea label="Observações internas" value={notes} onChange={(e) => setNotes(e.target.value)} error={errors.notes} maxLength={10000}
            hint="Visíveis somente à equipe da Alpha Select. Nunca são compartilhadas com clientes." />
          {dup && (
            <Alert kind="warning">
              <strong>Possível duplicidade.</strong>{' '}
              {dup.matches.length > 0 && (
                <>Cadastros com o mesmo telefone:{' '}
                  {dup.matches.map((m, i) => <span key={m.id}>{i > 0 && ', '}<Link to={`/candidatos/${m.id}`} target="_blank" rel="noopener">{m.fullName}</Link></span>)}.{' '}
                </>
              )}
              {dup.hiddenCount > 0 && <>Há {dup.hiddenCount} cadastro(s) semelhante(s) fora do seu acesso; consulte um administrador. </>}
              {!editing && (
                <div style={{ marginTop: 8 }}>
                  <Button size="sm" onClick={(e) => submit(e as unknown as FormEvent, true)} loading={busy}>Cadastrar mesmo assim (pessoa diferente)</Button>
                </div>
              )}
            </Alert>
          )}
        </div>
        <div className="modal-footer">
          <Link to={editing ? `/candidatos/${id}` : '/candidatos'} className="btn">Cancelar</Link>
          <Button type="submit" variant="primary" loading={busy} disabled={fullName.trim().length < 2}>{editing ? 'Salvar alterações' : 'Cadastrar'}</Button>
        </div>
      </form>
    </>
  );
}
