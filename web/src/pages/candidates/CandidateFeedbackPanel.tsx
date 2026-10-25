import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Button, Empty, ErrorState, Loading, TextArea, useToast } from '../../components/ui';
import { fmtDateTime } from '../../lib/format';

interface FeedbackItem {
  id: string;
  body: string;
  createdAt: string;
  authorName: string;
}

export function FeedbackPanel({ candidateId }: { candidateId: string }) {
  const { isAnRecruiter } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const queryKey = ['candidate-feedback', candidateId];
  const q = useQuery({
    queryKey,
    queryFn: () => api.get<{ items: FeedbackItem[] }>(`/api/candidates/${candidateId}/feedback`),
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.post(`/api/candidates/${candidateId}/feedback`, { body: body.trim() });
      setBody('');
      toast.success('Feedback registrado.');
      await qc.invalidateQueries({ queryKey });
    } catch (err) {
      toast.error(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card">
      <div className="card-header"><h2>Feedback do recrutador</h2></div>
      {isAnRecruiter && (
        <form className="card-body stack" onSubmit={submit}>
          <TextArea label="Registro de feedback" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000}
            hint="Cada envio fica registrado no histórico e pode ser consultado pela administração Alpha Select." />
          <div className="form-actions"><Button type="submit" variant="primary" loading={busy} disabled={!body.trim()}>Registrar feedback</Button></div>
        </form>
      )}
      {q.isLoading ? <Loading /> : q.isError ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : q.data!.items.length === 0 ? (
        <div className="card-body"><Empty title="Nenhum feedback registrado" /></div>
      ) : (
        <ul className="card-body stack" style={{ listStyle: 'none', margin: 0, padding: 16 }}>
          {q.data!.items.map((item) => (
            <li key={item.id} className="card" style={{ padding: 14 }}>
              <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
                <strong>{item.authorName}</strong><span className="muted small">{fmtDateTime(item.createdAt)}</span>
              </div>
              <div className="pre-wrap">{item.body}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
