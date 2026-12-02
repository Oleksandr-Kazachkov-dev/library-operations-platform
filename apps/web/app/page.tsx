'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { VoiceDesk } from './voice-desk';
import { Billing } from './billing';
import { Knowledge } from './knowledge';

const base = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Book = {
  id: string;
  title: string;
  author: string;
  category: string;
  summary: string;
  availableCopies: number;
};
type Session = { token: string; account: { name: string; email: string } };
type Reservation = { id: string; status: 'ACTIVE' | 'RETURNED'; book: Book };
type Event = { id: string; bookTitle: string; type: 'BOOK_RESERVED' | 'BOOK_RETURNED'; deliveredAt: string };
type IntegrationStatus = { googleCalendar: boolean; twilioVoice: boolean };
type CalendarReminder = { eventId: string; htmlLink?: string; dueDate: string };
type Result = { books: Book[]; page: number; hasMore: boolean };
const emptyCatalog: Result = { books: [], page: 1, hasMore: false };

class ApiError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

async function request<T>(path: string, options: { token?: string; post?: boolean; method?: 'PUT'; body?: object; signal?: AbortSignal } = {}) {
  const headers = new Headers();
  if (options.token) headers.set('Authorization', 'Bearer ' + options.token);
  if (options.body) headers.set('Content-Type', 'application/json');
  const response = await fetch(base + '/api' + path, {
    headers,
    method: options.method ?? (options.post ? 'POST' : 'GET'),
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });
  const result = await response.json();
  if (!response.ok) {
    throw new ApiError(response.status, Array.isArray(result.message) ? result.message[0] : result.message ?? 'Request failed.');
  }
  return result as T;
}

function message(error: unknown) {
  return error instanceof ApiError ? error.message : 'The API is unavailable. Try again in a moment.';
}

async function readEvents(token: string, signal: AbortSignal, receive: (events: Event[]) => void) {
  const response = await fetch(base + '/api/notifications/stream', {
    headers: { Authorization: 'Bearer ' + token },
    signal,
  });
  if (!response.ok || !response.body) throw new ApiError(response.status, 'Activity stream unavailable.');

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += value;
      buffer = buffer.replaceAll('\r\n', '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary >= 0) {
        const part = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const data = part.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
        if (data) receive(JSON.parse(data) as Event[]);
        boundary = buffer.indexOf('\n\n');
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export default function Dashboard() {
  const [session, setSession] = useState<Session | null>(null);
  const [catalog, setCatalog] = useState(emptyCatalog);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [events, setEvents] = useState<Event[]>([]);
  const [page, setPage] = useState(1);
  const [term, setTerm] = useState('');
  const [input, setInput] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [inventoryVersion, setInventoryVersion] = useState(0);
  const [integrations, setIntegrations] = useState<IntegrationStatus>({ googleCalendar: false, twilioVoice: false });
  const [calendarBusy, setCalendarBusy] = useState<string | null>(null);
  const [calendarLinks, setCalendarLinks] = useState<Record<string, CalendarReminder>>({});
  const [busy, setBusy] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [notice, setNotice] = useState('');
  const [live, setLive] = useState(false);
  const [register, setRegister] = useState(false);
  const authDialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const saved = sessionStorage.getItem('librarySession');
    if (saved) {
      try { setSession(JSON.parse(saved) as Session); }
      catch { sessionStorage.removeItem('librarySession'); }
    }
  }, []);

  useEffect(() => {
    const socket = io(base + '/inventory', { transports: ['websocket'] });
    socket.on('catalog.changed', () => setInventoryVersion((value) => value + 1));
    socket.on('connect', () => setInventoryVersion((value) => value + 1));
    return () => { socket.disconnect(); };
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    request<IntegrationStatus>('/integrations/status', { signal: abort.signal }).then(setIntegrations).catch(() => undefined);
    return () => abort.abort();
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    setCatalogLoading(true);
    setCatalogError('');
    request<Result>('/books?' + new URLSearchParams({ q: term, page: String(page) }), { signal: abort.signal })
      .then(setCatalog)
      .catch((error: unknown) => { if (!abort.signal.aborted) setCatalogError(message(error)); })
      .finally(() => { if (!abort.signal.aborted) setCatalogLoading(false); });
    return () => abort.abort();
  }, [term, page, refresh, inventoryVersion]);

  useEffect(() => {
    if (!session) return;
    const abort = new AbortController();
    request<Reservation[]>('/reservations', { token: session.token, signal: abort.signal })
      .then(setReservations)
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          sessionStorage.removeItem('librarySession');
          setSession(null);
          setReservations([]);
          setEvents([]);
          setNotice('Your session expired. Sign in again.');
        } else setNotice(message(error));
      });
    return () => abort.abort();
  }, [session, refresh]);

  useEffect(() => {
    if (!session) return;
    const abort = new AbortController();
    let retry: ReturnType<typeof setTimeout>;
    const listen = () => {
      readEvents(session.token, abort.signal, (records) => {
        setEvents(records);
        setLive(true);
      }).then(reconnect).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          sessionStorage.removeItem('librarySession');
          setSession(null);
          setReservations([]);
          setEvents([]);
          setNotice('Your session expired. Sign in again.');
        } else reconnect();
      });
    };
    function reconnect() {
      if (abort.signal.aborted) return;
      setLive(false);
      retry = setTimeout(listen, 3000);
    }
    listen();
    return () => { abort.abort(); clearTimeout(retry); setLive(false); };
  }, [session]);

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget).entries());
    setBusy(true);
    setNotice('');
    try {
      const account = await request<Session>('/accounts/' + (register ? 'register' : 'login'), { post: true, body: form });
      sessionStorage.setItem('librarySession', JSON.stringify(account));
      setSession(account);
      setNotice('Signed in as ' + account.account.name + '.');
      authDialog.current?.close();
    } catch (error) {
      setNotice(message(error));
    } finally { setBusy(false); }
  }

  async function changeReservation(path: string, success: string) {
    if (!session) { setNotice(''); authDialog.current?.showModal(); return; }
    setBusy(true);
    setNotice('');
    try {
      await request(path, { post: true, token: session.token });
      setNotice(success);
      setRefresh((value) => value + 1);
    } catch (error) {
      setNotice(message(error));
      if (error instanceof ApiError && (error.status === 409 || error.status === 401)) {
        setRefresh((value) => value + 1);
      }
    } finally { setBusy(false); }
  }

  async function addCalendarReminder(id: string) {
    if (!session) return;
    setCalendarBusy(id);
    setNotice('');
    try {
      const reminder = await request<CalendarReminder>('/integrations/google-calendar/reservations/' + id, {
        method: 'PUT', token: session.token,
      });
      setCalendarLinks((links) => ({ ...links, [id]: reminder }));
      setNotice('Return reminder added for ' + reminder.dueDate + '.');
    } catch (error) {
      setNotice(message(error));
    } finally { setCalendarBusy(null); }
  }

  function signOut() {
    sessionStorage.removeItem('librarySession');
    setSession(null);
    setReservations([]);
    setEvents([]);
    setCalendarLinks({});
    setNotice('Signed out.');
  }

  const active = reservations.filter((entry) => entry.status === 'ACTIVE');

  return (
    <main>
      <header className="top">
        <a href="/" className="brand"><span className="mark" aria-hidden="true">L</span>Library Operations</a>
        <div className="account">
          {session ? <><span>{session.account.name}</span><button className="secondary" onClick={signOut}>Sign out</button></>
            : <button className="secondary" onClick={() => { setNotice(''); authDialog.current?.showModal(); }}>Sign in</button>}
        </div>
      </header>

      <section className="intro" aria-labelledby="title">
        <h1 id="title">Engineering library</h1>
        <p>Find your next read, reserve a copy, and manage your loans.</p>
      </section>

      <div className="notice" role="status">{notice}</div>

      <div className="layout">
        <section aria-labelledby="collection">
          <div className="section-title"><h2 id="collection">Catalog</h2></div>
          <form className="search" role="search" onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setTerm(input.trim());
          }}>
            <input aria-label="Search by title or author" placeholder="Search title or author" value={input} onChange={(event) => setInput(event.target.value)} />
            <button type="submit">Search</button>
            {term && <button className="secondary" type="button" onClick={() => { setInput(''); setTerm(''); setPage(1); }}>Clear</button>}
          </form>
          {catalogError ? <p className="empty" role="alert">{catalogError}</p> : catalogLoading ? <p className="empty" role="status">Loading catalog…</p> : catalog.books.length === 0 ?
            <p className="empty">No books match your search.</p> : (
              <>
                <ul className="books">
                  {catalog.books.map((book) => (
                    <li key={book.id} className="book">
                      <span className="category">{book.category}</span>
                      <h3>{book.title}</h3>
                      <p className="author">{book.author}</p>
                      <p className="summary">{book.summary}</p>
                      <div className="book-footer">
                        <span className={book.availableCopies ? 'availability' : 'unavailable'}>{book.availableCopies ? book.availableCopies + ' available' : 'All copies reserved'}</span>
                        <button disabled={busy || !book.availableCopies || active.some((item) => item.book.id === book.id)}
                          onClick={() => changeReservation('/books/' + book.id + '/reservations', 'Book reserved.')}>
                          {active.some((item) => item.book.id === book.id) ? 'Reserved' : 'Reserve'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
                {(page > 1 || catalog.hasMore) && <nav aria-label="Catalog pages" className="pagination">
                  <button className="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
                  <span>Page {page}</span>
                  <button className="secondary" disabled={!catalog.hasMore} onClick={() => setPage(page + 1)}>Next</button>
                </nav>}
              </>
            )}
        </section>

        <aside>
          <section className="panel" aria-labelledby="loans-title">
            <h2 id="loans-title">My reservations</h2>
            {!session ? <p>Sign in to reserve and return books.</p> : active.length === 0 ? <p>No active reservations.</p> : <ul>
              {active.map((item) => <li key={item.id} className="reservation-actions">
                <strong>{item.book.title}</strong>
                <div className="integration-actions">
                  <button className="secondary" disabled={busy}
                    onClick={() => changeReservation('/reservations/' + item.id + '/return', 'Book returned.')}>Return</button>
                  {integrations.googleCalendar && (calendarLinks[item.id]?.htmlLink
                    ? <a href={calendarLinks[item.id].htmlLink} target="_blank" rel="noreferrer">Open reminder</a>
                    : <button className="secondary" disabled={calendarBusy !== null || Boolean(calendarLinks[item.id])}
                      onClick={() => addCalendarReminder(item.id)}>
                      {calendarLinks[item.id] ? 'Reminder added' : calendarBusy === item.id ? 'Adding…' : 'Add to Google Calendar'}
                    </button>)}
                </div>
              </li>)}
            </ul>}
          </section>
          <section className="panel" aria-labelledby="activity-title">
            <div className="section-title"><h2 id="activity-title">Activity</h2>{session && <span className="live">{live ? 'Live' : 'Connecting…'}</span>}</div>
            {events.length ? <ul key={session?.account.email}>
              {events.map((item) => <li key={item.id}><span>{item.type === 'BOOK_RESERVED' ? 'Reserved' : 'Returned'} <strong>{item.bookTitle}</strong></span></li>)}
            </ul> : <p>{session ? 'No recent activity.' : 'Your activity appears here after signing in.'}</p>}
          </section>
          {session && integrations.twilioVoice && <VoiceDesk key={session.account.email} getToken={async () => {
            const result = await request<{ token: string }>('/integrations/twilio/voice-token', { post: true, token: session.token });
            return result.token;
          }} />}
          {session && <Billing key={session.account.email} token={session.token} request={request} />}
        </aside>
      </div>

      {session && <Knowledge key={session.account.email} token={session.token} base={base} />}

      <dialog ref={authDialog} aria-labelledby="auth-title" onClose={() => setNotice('')}>
        <form onSubmit={authenticate} key={String(register)}>
          <div className="section-title">
            <h2 id="auth-title">{register ? 'Create account' : 'Sign in'}</h2>
            <button type="button" className="secondary" onClick={() => authDialog.current?.close()}>Close</button>
          </div>
          {register && <label>Name<input name="name" required minLength={2} maxLength={80} autoComplete="name" /></label>}
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <label>Password<input name="password" type="password" required minLength={10} maxLength={128}
            autoComplete={register ? 'new-password' : 'current-password'} /></label>
          {notice && <p role="status">{notice}</p>}
          <button type="submit" disabled={busy}>{register ? 'Create account' : 'Sign in'}</button>
          <button type="button" className="secondary" onClick={() => { setRegister(!register); setNotice(''); }}>
            {register ? 'Use an existing account' : 'Create an account'}
          </button>
        </form>
      </dialog>
    </main>
  );
}
