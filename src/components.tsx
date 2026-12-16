import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { en } from './catalog.ts';
import { safeLink } from './domain.ts';

export function Logo() {
  return (
    <span className="brand">
      <img className="brand-light" src="/brand/aui-robotics-club-logo-black.png" alt={en.club} />
      <img className="brand-dark" src="/brand/aui-robotics-club-logo-white.png" alt={en.club} />
      <span className="brand-text">{en.club}</span>
    </span>
  );
}

export function Page({ title, actions, children, intro }: {
  title: string; actions?: ReactNode; children: ReactNode; intro?: string;
}) {
  return <>
    <header className="page-heading">
      <div><h1>{title}</h1>{intro && <p>{intro}</p>}</div>
      {actions && <div className="actions">{actions}</div>}
    </header>
    {children}
  </>;
}

export function Status({ error, retry }: { error?: string; retry?: () => void }) {
  return <div className="notice" role={error ? 'alert' : 'status'}>
    <p>{error || en.loading}</p>
    {error && retry && <button onClick={retry}>{en.retry}</button>}
  </div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="empty"><p>{title}</p>{children}</div>;
}

export function Unavailable() {
  return <Page title={en.unavailable}><Link to="/">{en.home}</Link></Page>;
}

export function InlineError({ children }: { children?: ReactNode }) {
  return children && <p className="error" role="alert">{children}</p>;
}

export function CopyLink() {
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname + location.search);
      setMessage('Link copied.');
    } catch {
      setMessage('Copy this page address from your browser.');
    }
  }
  return <><button type="button" onClick={() => void copy()}>Copy link</button>
    <span className="copy-status" aria-live="polite">{message}</span></>;
}

export function Markdown({ source }: { source: string }) {
  return <div className="markdown" dir="auto">
    {source.split(/\n{2,}/).map((paragraph, index) => (
      <p key={index}>{paragraph.split(/(\[[^\]\r\n]+\]\(https:\/\/[^)]*\))/).map((part, position) => {
        const link = /^\[([^\]]+)\]\((https:\/\/[^)]*)\)$/.exec(part);
        const href = link && safeLink(link[2]);
        return href ? <a key={position} href={href} rel="noreferrer">{link[1]}</a> : part;
      })}</p>
    ))}
  </div>;
}

export function Icon({ name }: { name: 'tasks' | 'projects' | 'inbox' | 'club' | 'home' | 'more' }) {
  const paths = {
    home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
    tasks: 'm4 7 1.5 1.5L8 5.5M11 7h9M4 13l1.5 1.5L8 11.5M11 13h9M4 19l1.5 1.5L8 17.5M11 19h9',
    projects: 'M3 6h7l2 2h9v12H3z',
    inbox: 'M3 15 6 5h12l3 10v5H3zM3 15h6l1 2h4l1-2h6',
    club: 'M12 3 3 8v2h18V8zM5 12v6m4-6v6m6-6v6m4-6v6M3 21h18',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
  };
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name === 'more' ? 3 : 1.6} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>;
}
