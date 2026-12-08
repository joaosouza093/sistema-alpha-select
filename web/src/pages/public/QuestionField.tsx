import { TextArea } from '../../components/ui';

export interface PublicQuestion { id: string; text: string; type?: 'sim_nao' | 'texto' }

/** Pergunta da vaga: "Sim"/"Não" ou resposta livre. */
export function QuestionField({ q, value, onChange, name }: { q: PublicQuestion; value: string | undefined; onChange: (v: string) => void; name: string }) {
  if (q.type === 'texto') {
    return (
      <TextArea label={`${q.text} *`} value={value ?? ''} onChange={(e) => onChange(e.target.value)} rows={3} maxLength={1000} required />
    );
  }
  return (
    <fieldset className="question">
      <legend>{q.text} <span aria-hidden>*</span></legend>
      <div className="row">
        {(['sim', 'nao'] as const).map((v) => (
          <label key={v} className="checkbox">
            <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} required />
            <span>{v === 'sim' ? 'Sim' : 'Não'}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Todas respondidas (texto livre conta só com algo escrito). */
export const allAnswered = (questions: PublicQuestion[], answers: Record<string, string>) =>
  questions.every((q) => (answers[q.id] ?? '').trim().length > 0);
