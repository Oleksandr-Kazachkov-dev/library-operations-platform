'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';

type Document = { id: string; name: string; status: 'PENDING' | 'READY' | 'FAILED' };
type Source = { id: string; name: string; chunk: number; quote: string };
type Sources = { citations: Source[]; related: string[]; grounded: boolean };
const emptySources: Sources = { citations: [], related: [], grounded: false };

export function Knowledge({ token, base }: { token: string; base: string }) {
  const [enabled, setEnabled] = useState(false);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [sources, setSources] = useState<Sources>(emptySources);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [asking, setAsking] = useState(false);
  const currentAnswer = useRef<AbortController | null>(null);
  const headers = { Authorization: 'Bearer ' + token };

  useEffect(() => {
    const abort = new AbortController();
    const settings = { signal: abort.signal };
    let interval: ReturnType<typeof setInterval> | undefined;
    const url = base + '/api/knowledge';
    const refresh = async () => {
      try {
        const response = await fetch(url + '/documents', { ...settings, headers: { Authorization: 'Bearer ' + token } });
        if (response.ok) setDocuments(await response.json() as Document[]);
      } catch { /* The next poll retries temporary errors. */ }
    };
    void fetch(url + '/status', settings).then(async (response) => {
      if (!response.ok || !(await response.json()).enabled || abort.signal.aborted) return;
      setEnabled(true);
      void refresh();
      interval = setInterval(refresh, 2000);
    }).catch(() => undefined);
    return () => { abort.abort(); clearInterval(interval); currentAnswer.current?.abort(); };
  }, [base, token]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const files = new FormData(form).getAll('documents').filter((file): file is File => file instanceof File && file.size > 0);
    if (!files.length) return;
    if (files.length > 3) { setError('Choose up to three files at a time.'); return; }
    setUploading(true);
    setError('');
    try {
      const results = await Promise.allSettled(files.map(async (file) => {
        const data = new FormData();
        data.append('file', file);
        const response = await fetch(base + '/api/knowledge/documents', { method: 'POST', headers, body: data });
        if (!response.ok) throw new Error('Document upload failed.');
        return response.json() as Promise<Document>;
      }));
      const uploaded = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
      setDocuments((current) => [...uploaded, ...current.filter(({ id }) => !uploaded.some((item) => item.id === id))]);
      if (uploaded.length < results.length) setError('Some documents could not be uploaded. Check format and size.');
      form.reset();
    } finally { setUploading(false); }
  }

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAsking(true);
    setAnswer('');
    setSources(emptySources);
    setError('');
    const abort = new AbortController();
    currentAnswer.current = abort;
    try {
      const response = await fetch(base + '/api/knowledge/answers', {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }), signal: abort.signal,
      });
      if (!response.ok || !response.body) throw new Error('The Knowledge Assistant is unavailable.');
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '';
      let completed = false;
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          pending = (pending + value).replaceAll('\r\n', '\n');
          let end = pending.indexOf('\n\n');
          while (end !== -1) {
            const frame = pending.slice(0, end).split('\n');
            pending = pending.slice(end + 2);
            const name = frame.find((line) => line.startsWith('event: '))?.slice(7);
            const data = frame.find((line) => line.startsWith('data: '))?.slice(6);
            if (name === 'sources' && data) setSources(JSON.parse(data) as Sources);
            if (name === 'delta' && data) setAnswer((text) => text + String(JSON.parse(data)));
            if (name === 'error' && data) throw new Error(JSON.parse(data).message);
            if (name === 'done') completed = true;
            end = pending.indexOf('\n\n');
          }
        }
        if (!completed) throw new Error('The answer stream closed. Ask again to retry.');
      } finally { reader.releaseLock(); }
    } catch (reason) {
      if (!abort.signal.aborted) setError(reason instanceof Error ? reason.message : 'Answer failed.');
    } finally {
      if (currentAnswer.current === abort) currentAnswer.current = null;
      setAsking(false);
    }
  }

  if (!enabled) return null;
  return (
    <section className="panel knowledge" aria-labelledby="knowledge-title">
      <h2 id="knowledge-title">Knowledge Assistant</h2>
      <p>Upload private PDF, DOCX, Markdown, or TXT files and ask questions with citations.</p>
      <form className="search" onSubmit={upload}>
        <input aria-label="Knowledge documents" type="file" name="documents" accept=".pdf,.docx,.md,.txt" multiple required />
        <button type="submit" className="secondary" disabled={uploading}>{uploading ? 'Uploading…' : 'Upload'}</button>
      </form>
      {documents.length > 0 && <ul aria-label="Indexed documents">
        {documents.map((doc) => <li key={doc.id}><strong>{doc.name}</strong><span>{doc.status === 'PENDING' ? 'Indexing' : doc.status === 'READY' ? 'Ready' : 'Failed'}</span></li>)}
      </ul>}
      <form className="search" onSubmit={ask}>
        <input aria-label="Question about your documents" value={question} onChange={(event) => setQuestion(event.target.value)} minLength={3} maxLength={500} required />
        <button disabled={asking || !documents.some((doc) => doc.status === 'READY')}>{asking ? 'Checking sources…' : 'Ask'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {answer && <p className="knowledge-answer" role="status">{answer}</p>}
      {sources.citations.length > 0 && <ul aria-label="Answer citations">
        {sources.citations.map((source, index) => <li key={source.id + index}>
          <div><strong>{source.name} · Chunk {source.chunk}</strong><p>{source.quote}</p></div>
        </li>)}
      </ul>}
      {sources.related.length > 0 && <p>Related documents — {sources.related.join(', ')}</p>}
    </section>
  );
}
