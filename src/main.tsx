import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import { en } from './catalog.ts';
import { api, configured, data, rpc, useInvalidation, useResource, Workspace, type Actor } from './data.ts';
import { Icon, InlineError, Logo, Page, Status, Unavailable } from './components.tsx';
import { Dashboard, Inbox, MyTasks, Directory, Settings, Admin } from './personal.tsx';
import { Board, Project, Projects, Task } from './work.tsx';
import { Finance, Inventory, Requests } from './finance.tsx';
import { Contributions, JournalScreen, ShareSponsor, SponsorPage } from './sharing.tsx';
import { Apply } from './apply.tsx';
import { Calendar, Companies, CompanyImport, Events, Meetings, Recruitment } from './operations.tsx';
import './style.css';
import { AxisTheme, Button, Card, FormField, Input, MoreMenu, Navigation, NavigationLink, ShellLayout } from './components/ui/index.tsx';

let confirmationToken: string | null = null;
if (location.pathname === '/auth/confirm') {
  const fragment = new URLSearchParams(location.hash.slice(1));
  confirmationToken = fragment.get('token_hash');
  if (location.hash || location.search) history.replaceState(history.state, '', location.pathname);
}

function SignIn({ confirm, authenticated }: { confirm?: boolean; authenticated: () => void }) {
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    const email = String(new FormData(event.currentTarget).get('email') || '');
    try {
      if (!configured) throw new Error();
      const result = await api.functions.invoke('identity', { body: { action: 'login', email } });
      if (result.error) throw result.error;
      setMessage(en.submitted);
    } catch {
      setError('Axis couldn’t request a link right now. Try again in a moment.');
    } finally {
      setBusy(false);
    }
  }
  async function redeem() {
    setBusy(true);
    setError('');
    try {
      if (!confirmationToken || !configured) throw new Error();
      const result = await api.auth.verifyOtp({ token_hash: confirmationToken, type: 'email' });
      confirmationToken = null;
      if (result.error) throw result.error;
      await rpc('register_device');
      authenticated();
      const returnRoute = sessionStorage.getItem('axis-return');
      sessionStorage.removeItem('axis-return');
      navigate(returnRoute && /^\/(s|projects|tasks|boards)\/[a-z0-9/-]+$/.test(returnRoute) ? returnRoute : '/', { replace: true });
    } catch {
      setError('This link is expired, used or unavailable. Request a fresh sign-in link.');
    } finally {
      setBusy(false);
    }
  }
  return <main className="sign-in" id="main">
    <header className="sign-in-brand"><Logo /></header>
    <div className="sign-in-content">
      <section className="sign-in-title">
        <h1>Axis</h1>
        <p>Projects and club operations.</p>
      </section>
      <Card as="section" styleType="tile" className="sign-in-form">
        <h2>{confirm ? 'Confirm sign-in' : 'Sign in'}</h2>
        {confirm ? <>
          <p>Confirm to open Axis on this device.</p>
          {confirmationToken && <Button variant="primary" loading={busy} onClick={() => void redeem()}>
            {busy ? 'Confirming…' : 'Confirm sign-in'}
          </Button>}
          {!confirmationToken && !error && <p>This link is unavailable.</p>}
          <p><Link to="/sign-in">Request a fresh link</Link></p>
        </> : <form onSubmit={request} className="form">
          <p className="sign-in-help">We’ll email you a link to sign in.</p>
          <FormField label="Invited email address"><Input name="email" type="email" autoComplete="email" required maxLength={254} /></FormField>
          <Button variant="primary" loading={busy}>{busy ? 'Requesting…' : 'Send sign-in link'}</Button>
          <p className="form-status" role="status">{message}</p>
        </form>}
        <InlineError>{error}</InlineError>
      </Card>
    </div>
    <footer><a href={'mailto:' + en.support}>Contact AUI Robotics Club</a></footer>
  </main>;
}

function App({ onThemeChange }: { onThemeChange: (theme: string) => void }) {
  const { pathname } = useLocation();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [actor, setActor] = useState<Actor | null>();
  const [actorOwner,setActorOwner] = useState<string>();
  const [online, setOnline] = useState(navigator.onLine);
  const [problem, setProblem] = useState('');
  const [epoch, setEpoch] = useState(0);
  const refresh = useCallback(() => setEpoch(value => value + 1), []);
  const sessionUser = session?.user.id;
  useEffect(() => {
    void api.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: { subscription } } = api.auth.onAuthStateChange((_kind, updated) => {
      setSession(updated);
    });
    function syncOnline() {
      setActor(undefined);
      setOnline(navigator.onLine);
      refresh();
    }
    function foreground() { if (!document.hidden) refresh(); }
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    document.addEventListener('visibilitychange', foreground);
    const accessCheck = window.setInterval(foreground, 60_000);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
      document.removeEventListener('visibilitychange', foreground);
      window.clearInterval(accessCheck);
    };
  }, [refresh]);

  useEffect(() => {
    if (!sessionUser || !online) {
      setActor(null);
      return;
    }
    let active = true;
    void rpc<Actor>('axis_context').then(result => {
      if (active) {
        setProblem('');
        setActor(result.person ? result : null);
        setActorOwner(sessionUser);
      }
    }).catch(() => {
      if (active) {
        setActor(null);
        setActorOwner(sessionUser);
        setProblem('Axis is temporarily unavailable.');
      }
    });
    return () => { active = false; };
  }, [sessionUser, session?.access_token, epoch, online]);

  const signOut = useCallback(async () => {
    if (navigator.onLine) {
      try { await rpc('revoke_device'); } catch { /* Auth also removes its server session. */ }
    }
    const result = await api.auth.signOut({ scope: 'local' });
    if (result.error && navigator.onLine) throw new Error('Sign-out failed. Try again.');
    setActor(null);
    setSession(null);
  }, []);

  if (!online) return <main className="fallback" id="main"><Logo /><Status error={en.offline} /></main>;
  if (pathname === '/apply') return <Apply />;
  if (pathname === '/auth/confirm') return <SignIn confirm authenticated={refresh} />;
  if (session === undefined || (session && (actor === undefined || actorOwner !== sessionUser))) {
    return <main className="fallback" id="main"><Status /></main>;
  }
  if (!session) {
    if (/^\/(s|projects|tasks|boards)\/[a-z0-9/-]+$/.test(pathname)) sessionStorage.setItem('axis-return',pathname);
    return <SignIn authenticated={refresh} />;
  }
  if (!actor) return <main className="fallback" id="main"><Logo />
    <Status error={problem || en.invalidSession} retry={refresh} />
    <Button onClick={() => void signOut()}>Return to sign-in</Button>
  </main>;
  return <Workspace.Provider key={actor.person} value={{ actor, epoch, refresh, signOut }}>
    <Shell actor={actor} signOut={signOut} onThemeChange={onThemeChange} />
  </Workspace.Provider>;
}

function Shell({ actor, signOut, onThemeChange }: {
  actor: Actor; signOut: () => Promise<void>; onThemeChange: (theme: string) => void;
}) {
  useInvalidation('axis:person:' + actor.person);
  const theme = useResource('theme:' + actor.person, async () => actor.internal
    ? data<{ theme: string } | null>(api.from('preferences').select('theme').eq('person', actor.person).maybeSingle())
    : null);
  const preference = theme.value?.theme;
  useEffect(() => {
    if (preference) onThemeChange(preference);
  }, [preference, onThemeChange]);
  useEffect(() => () => onThemeChange('system'), [onThemeChange]);
  const [signOutError, setSignOutError] = useState('');
  function logout() {
    setSignOutError('');
    void signOut().catch((error: Error) => setSignOutError(error.message));
  }
  const { pathname } = useLocation();
  const sponsor = /^\/s\/([a-z0-9-]+)$/.exec(pathname);
  if (actor.external && sponsor) return <SponsorPage slug={sponsor[1]} />;
  if (actor.external) return <main className="fallback" id="main"><Logo />
    <Unavailable /><Button onClick={logout}>{en.signOut}</Button><InlineError>{signOutError}</InlineError>
  </main>;
  const links = [
    ...(actor.member ? [{ to: '/me/tasks', label: en.taskTitle, icon: 'tasks' as const }] : []),
    { to: '/projects', label: en.projectTitle, icon: 'projects' as const },
    { to: '/inbox', label: en.inboxTitle, icon: 'inbox' as const },
  ];
  const sideFooter = <>
    {actor.member && <NavigationLink to="/members">{en.members}</NavigationLink>}
    <NavigationLink to="/calendar">Calendar</NavigationLink>
    <NavigationLink to="/me/meetings">My meetings</NavigationLink>
    {actor.member && <><NavigationLink to="/me/loans">My loans</NavigationLink><NavigationLink to="/me/requests">My requests</NavigationLink><NavigationLink to="/me/contributions">My contributions</NavigationLink></>}
    <NavigationLink to="/me/settings">{en.settings}</NavigationLink>
    <Button variant="quiet" onClick={logout}>{en.signOut}</Button>
  </>;
  const requireBoard = (element: ReactNode) => actor.board ? element : <Unavailable />;
  const requireMember = (element: ReactNode) => actor.member ? element : <Unavailable />;
  return <ShellLayout>
    <aside className="rail">
      <Link className="product" to="/" aria-label="Axis dashboard">Axis</Link>
      <Navigation aria-label="Workspace" className="rail-main">
        {actor.member && <NavigationLink to="/" end><Icon name="home" />{en.home}</NavigationLink>}
        {links.map(link => <NavigationLink key={link.to} to={link.to}><Icon name={link.icon} />{link.label}</NavigationLink>)}
        {actor.board && <NavigationLink to="/club"><Icon name="club" />{en.clubTitle}</NavigationLink>}
      </Navigation>
      <Navigation aria-label="Account and club resources" className="rail-bottom">{sideFooter}</Navigation>
      <div className="rail-brand"><Logo /></div>
    </aside>
    <header className="mobile-header"><Link className="product" to="/">Axis</Link><Logo /></header>
    <main id="main" className="main-content" tabIndex={-1}>
      <InlineError>{signOutError}</InlineError>
      <Routes>
        <Route index element={actor.member ? <Dashboard /> : <Navigate to="/projects" replace />} />
        <Route path="/sign-in" element={<Navigate to="/" replace />} />
        <Route path="/me/tasks" element={requireMember(<MyTasks />)} />
        <Route path="/me/settings" element={<Settings />} />
        <Route path="/members" element={requireMember(<Directory />)} />
        <Route path="/members/:personId" element={requireMember(<Directory />)} />
        <Route path="/inbox" element={<Inbox />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/projects/new" element={requireBoard(<Projects create />)} />
        <Route path="/projects/:projectId/journal" element={<JournalScreen />} />
        <Route path="/projects/:projectId/journal/new" element={<JournalScreen create />} />
        <Route path="/journal/:postId" element={<JournalScreen />} />
        <Route path="/projects/:projectId/*" element={<Project />} />
        <Route path="/boards/:boardId" element={<Board />} />
        <Route path="/boards/:boardId/list" element={<Board list />} />
        <Route path="/tasks/:taskId" element={<Task />} />
        <Route path="/club" element={requireBoard(<Board club />)} />
        <Route path="/club/list" element={requireBoard(<Board club list />)} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/me/meetings" element={<Meetings />} />
        <Route path="/meetings/:meetingId" element={<Meetings />} />
        <Route path="/club/events" element={requireBoard(<Events />)} />
        <Route path="/club/events/history" element={requireBoard(<Events history />)} />
        <Route path="/club/events/template" element={requireBoard(<Events templates />)} />
        <Route path="/club/events/:eventId" element={requireBoard(<Events />)} />
        <Route path="/club/meetings" element={requireBoard(<Meetings club />)} />
        <Route path="/club/meetings/:meetingId" element={requireBoard(<Meetings club />)} />
        <Route path="/club/sponsors" element={requireBoard(<Companies />)} />
        <Route path="/club/sponsors/import" element={requireBoard(<CompanyImport />)} />
        <Route path="/club/sponsors/:companyId" element={requireBoard(<Companies />)} />
        <Route path="/club/recruitment" element={requireBoard(<Recruitment />)} />
        <Route path="/club/recruitment/:applicationId" element={requireBoard(<Recruitment />)} />
        <Route path="/me/loans" element={requireMember(<Inventory />)} />
        <Route path="/inventory/:itemId" element={requireMember(<Inventory />)} />
        <Route path="/club/inventory" element={requireBoard(<Inventory club />)} />
        <Route path="/club/inventory/:itemId" element={requireBoard(<Inventory club />)} />
        <Route path="/me/requests" element={requireMember(<Requests />)} />
        <Route path="/requests/:requestId" element={requireMember(<Requests />)} />
        <Route path="/club/requests" element={requireBoard(<Requests club />)} />
        <Route path="/club/finance" element={requireBoard(<Finance />)} />
        <Route path="/club/finance/:financeId" element={requireBoard(<Finance />)} />
        <Route path="/club/sponsors/:companyId/page" element={requireBoard(<ShareSponsor />)} />
        <Route path="/club/publications" element={requireBoard(<JournalScreen queue />)} />
        <Route path="/club/reports" element={requireBoard(<Contributions reports />)} />
        <Route path="/me/contributions" element={requireMember(<Contributions />)} />
        <Route path="/club/admin/:section" element={requireBoard(<Admin />)} />
        <Route path="*" element={<Unavailable />} />
      </Routes>
    </main>
    <Navigation className="mobile-nav" aria-label="Workspace">
      {actor.member && <NavigationLink to="/" end><Icon name="home" />{en.home}</NavigationLink>}
      {links.map(link => <NavigationLink key={link.to} to={link.to}>
        <Icon name={link.icon} />{link.label}
      </NavigationLink>)}
      <MoreMenu label="More" icon={<Icon name="more" />}>
        {actor.board && <NavigationLink to="/club">{en.clubTitle}</NavigationLink>}
        {sideFooter}
      </MoreMenu>
    </Navigation>
  </ShellLayout>;
}

function Root() {
  const [theme, setTheme] = useState('system');
  return <AxisTheme preference={theme}><BrowserRouter><App onThemeChange={setTheme} /></BrowserRouter></AxisTheme>;
}

createRoot(document.getElementById('root')!).render(<Root />);
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {});
}
