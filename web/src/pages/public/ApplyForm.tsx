import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '../../api/client';
import { Alert, Button, Checkbox, TextField, fieldErrors } from '../../components/ui';
import { QuestionField, allAnswered, type PublicQuestion } from './QuestionField';
import { emptyProfile, type ProfileValues } from '../../components/ProfileFields';
import { AddressBlock } from '../../components/AddressBlock';

const ACCEPT = '.pdf,.doc,.docx,.odt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text';

/**
 * Formulário de candidatura (com vaga) ou de banco de talentos (sem vaga).
 * Envia "dados" (JSON) antes do arquivo "curriculo".
 */
export function ApplyForm({ endpoint, questions = [], title }: { endpoint: string; questions?: PublicQuestion[]; title: string }) {
  const opts = useQuery({ queryKey: ['auth-options'], queryFn: () => api.get<{ maxUploadMb?: number }>('/api/auth/options'), staleTime: Infinity });
  const [f, setF] = useState({ fullName: '', email: '', phone: '', cpf: '' });
  const [profile, setProfile] = useState<ProfileValues>(emptyProfile);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [accept, setAccept] = useState(false);
  const [whatsapp, setWhatsapp] = useState(false);
  const [website, setWebsite] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const maxMb = opts.data?.maxUploadMb ?? 4;
  const tooBig = !!file && file.size > maxMb * 1024 * 1024;
  const answeredAll = allAnswered(questions, answers);
  // Mesmos dados do cadastro interno (pedido de dez/2026), mais e-mail para o candidato acompanhar.
  const profileOk = [profile.birthDate, profile.postalCode, profile.city, profile.state, profile.addressStreet].every((v) => v.trim())
    && f.cpf.replace(/\D/g, '').length === 11;
  const ready = f.fullName.trim().length >= 2 && f.email && f.phone.trim() && profileOk && file && !tooBig && accept && answeredAll;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || !file) return;
    setBusy(true);
    setError(null);
    setErrors({});
    const data = {
      fullName: f.fullName,
      email: f.email,
      phone: f.phone || null,
      cpf: f.cpf,
      birthDate: profile.birthDate,
      postalCode: profile.postalCode,
      city: profile.city.trim(),
      state: profile.state,
      addressStreet: profile.addressStreet.trim(),
      course: profile.course.trim() || null,
      answers: questions.map((q) => ({ id: q.id, answer: (answers[q.id] ?? '').trim() })),
      acceptPrivacy: accept,
      whatsappOptIn: whatsapp && !!f.phone,
      ...(website ? { website } : {}),
    };
    const fd = new FormData();
    fd.append('dados', JSON.stringify(data));
    fd.append('curriculo', file);
    try {
      const r = await api.post<{ message: string }>(endpoint, fd);
      setDone(r?.message ?? 'Recebido. Obrigado!');
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err instanceof ApiError ? err.message : 'Não foi possível enviar. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  if (done) return <Alert kind="success">{done}</Alert>;

  return (
    <form className="stack" onSubmit={submit} noValidate aria-label={title}>
      {error && <Alert>{error}</Alert>}
      <h3 className="form-section">Dados pessoais</h3>
      <TextField label="Nome completo" value={f.fullName} onChange={set('fullName')} autoComplete="name" maxLength={160} required error={errors.fullName} />
      <div className="grid grid-2">
        <TextField label="E-mail" type="email" value={f.email} onChange={set('email')} autoComplete="email" required error={errors.email} />
        <TextField label="Telefone / WhatsApp" type="tel" value={f.phone} onChange={set('phone')} autoComplete="tel" required error={errors.phone} />
      </div>
      {f.phone && (
        <Checkbox checked={whatsapp} onChange={(e) => setWhatsapp(e.target.checked)}
          label="Quero receber avisos sobre esta candidatura pelo WhatsApp (para cancelar, é só responder SAIR)." />
      )}
      <div className="grid grid-2">
        <TextField label="Data de nascimento" type="date" value={profile.birthDate} onChange={(e) => setProfile((p) => ({ ...p, birthDate: e.target.value }))}
          max={new Date().toISOString().slice(0, 10)} min="1900-01-01" required error={errors.birthDate} autoComplete="bday" />
        <TextField label="CPF" value={f.cpf} onChange={set('cpf')} inputMode="numeric" maxLength={14} placeholder="000.000.000-00" required error={errors.cpf} />
      </div>
      <AddressBlock value={profile} onChange={setProfile} errors={errors} required />
      <TextField label="Formação" value={profile.course} onChange={(e) => setProfile((p) => ({ ...p, course: e.target.value }))} maxLength={120}
        placeholder="Ex.: Técnico em Administração, Superior em Recursos Humanos" hint="Opcional." error={errors.course} />
      {questions.map((q) => (
        <QuestionField key={q.id} q={q} name={`q-${q.id}`} value={answers[q.id]} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
      ))}
      <h3 className="form-section">Currículo</h3>
      <div className="field">
        <label htmlFor="curriculo">Currículo <span aria-hidden>*</span></label>
        <input id="curriculo" ref={fileRef} type="file" accept={ACCEPT} className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        <span className="hint">PDF, DOC, DOCX ou ODT, até {maxMb} MB.</span>
        {tooBig && <span className="error" role="alert">Arquivo acima de {maxMb} MB.</span>}
      </div>
      {/* Campo isca para robôs: invisível e fora da navegação. */}
      <div className="sr-only" aria-hidden="true">
        <label htmlFor="website">Site</label>
        <input id="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <details className="privacy">
        <summary>Aviso de privacidade</summary>
        <p>
          A Alpha Select usa seus dados (nome, contatos, data de nascimento, endereço, área de interesse, formação, LinkedIn, pretensão, currículo e respostas) para analisar sua candidatura e
          para futuras oportunidades compatíveis do banco de talentos. Seus dados só são apresentados a uma empresa contratante
          se o seu perfil avançar no processo. Você pode consultar, corrigir, baixar ou excluir seus dados a qualquer momento em{' '}
          <a href="/meus-dados" target="_blank" rel="noreferrer">Meus dados</a>. Se não houver atividade no seu cadastro por um
          longo período, avisaremos por e-mail antes de excluí-lo.
        </p>
      </details>
      <Checkbox checked={accept} onChange={(e) => setAccept(e.target.checked)}
        label="Li o aviso de privacidade e autorizo o tratamento dos meus dados para processos seletivos da Alpha Select." />
      <Button type="submit" variant="primary" loading={busy} disabled={!ready}>Enviar</Button>
    </form>
  );
}
