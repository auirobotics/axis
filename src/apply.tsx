import { useEffect, useRef, useState } from 'react';
import { Logo, InlineError } from './components.tsx';
import { api } from './data.ts';
import { Button, Card, Checkbox, EmptyState, Fieldset, FormField, Input, PageHeader, Textarea } from './components/ui/index.tsx';

declare global {
  interface Window {
    turnstile?: {
      render: (host: HTMLElement, options: Record<string, unknown>) => string;
      reset: (widget: string) => void;
      remove: (widget: string) => void;
    };
  }
}

const publicKey = import.meta.env.VITE_AXIS_TURNSTILE_SITE_KEY;
const privacyNotice = import.meta.env.VITE_AXIS_APPLICATION_NOTICE;
const teams = ['Mechanical','Electronics','Software','Design','Outreach'];

export function Apply() {
  const host = useRef<HTMLDivElement>(null);
  const widget = useRef<string>(undefined);
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!publicKey || !privacyNotice) return;
    let active = true;
    function render() {
      if (!active || !window.turnstile || !host.current) return;
      widget.current = window.turnstile.render(host.current, {
        sitekey: publicKey, action: 'axis-apply', theme: 'auto',
        callback: (value: string) => { setToken(value); setError(''); },
        'expired-callback': () => setToken(''),
        'error-callback': () => { setToken(''); setError('Refresh the security check and try again.'); },
      });
    }
    let script = document.querySelector<HTMLScriptElement>('script[data-axis-turnstile]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.dataset.axisTurnstile = 'true';
      document.head.appendChild(script);
    }
    function failed() { setError('The security check is unavailable. Try again later.'); }
    script.addEventListener('load', render);
    script.addEventListener('error', failed);
    if (window.turnstile) render();
    return () => {
      active = false;
      script.removeEventListener('load', render);
      script.removeEventListener('error', failed);
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = undefined;
    };
  }, []);

  return <main className="sign-in" id="main">
    <Logo /><PageHeader title="Apply to AUI Robotics Club" />
    {!publicKey || !privacyNotice ? <EmptyState title="Applications are currently unavailable." /> : <>
      {status ? <p role="status">{status}</p> : <Card as="form" className="form" onSubmit={async event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        if (!values.getAll('team').length) { setError('Choose at least one team.'); return; }
        setBusy(true); setError('');
        try {
          const result = await api.functions.invoke('application', { body: { token, details: {
            name: values.get('name'), email: values.get('email'), major: values.get('major'),
            grad_year: Number(values.get('year')), teams: values.getAll('team'), skills: values.get('skills'),
            acknowledged: values.has('acknowledged'),
          } } });
          if (result.error) throw result.error;
          setStatus('Your submission was received for review.');
        } catch {
          setError('Check the form, complete a new security check and try again.');
        } finally {
          if (widget.current) window.turnstile?.reset(widget.current);
          setToken(''); setBusy(false);
        }
      }}>
        <div className="form-grid">
          <FormField label="Name"><Input name="name" autoComplete="name" required maxLength={120} /></FormField>
          <FormField label="Email"><Input name="email" type="email" autoComplete="email" required maxLength={254} /></FormField>
          <FormField label="Major"><Input name="major" required maxLength={100} /></FormField>
          <FormField label="Graduation year"><Input name="year" type="number" min={1980} max={2200} required /></FormField>
        </div>
        <Fieldset legend="Teams you’re interested in">{teams.map(team =>
          <FormField key={team} checkbox label={team}><Checkbox name="team" value={team} /></FormField>)}</Fieldset>
        <FormField label="Skills"><Textarea name="skills" maxLength={4000} /></FormField>
        <p>{privacyNotice}</p>
        <FormField checkbox label="I have read the privacy notice."><Checkbox name="acknowledged" required /></FormField>
        <div ref={host} /><InlineError>{error}</InlineError>
        <Button variant="primary" loading={busy} disabled={busy || !token}>Submit application</Button>
      </Card>}
    </>}
  </main>;
}
