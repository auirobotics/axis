import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, useParams, useSearchParams } from 'react-router-dom';
import { en } from './catalog.ts';
import { CopyLink, Empty, InlineError, Page, Status, Unavailable } from './components.tsx';
import { api, data, rpc, useMutation, useResource, useWorkspace } from './data.ts';
import { clubTimeZone, dayLabel, localDay, priorities, taskGroups, type Priority } from './domain.ts';

type TaskSummary = { id: string; title: string; due: string | null; priority: Priority; version: number };
type ProjectSummary = { id: string; name: string; slug: string; status: string; archived_at: string | null };
type Person = { id: string; name: string; status: string };
type Profile = { person: string; major: string | null; grad_year: number | null; team: string | null; skills: string[] };
type Identity = { id: string; person: string; email: string };
type Preference = { digest: boolean; theme: string };
type Device = { id: string; auth_session: string; issued: string; expires: string; revoked: string | null };
type Notice = { id: string; kind: string; target_type: string; target_id: string; read_at: string | null; created_at: string };
const officeNames = ['President', 'VP', 'Treasurer', 'Secretary'];

function TaskRow({ entry }: { entry: TaskSummary }) {
  const overdue = entry.due && entry.due < localDay();
  return <li className="row">
    <Link className="row-title" to={'/tasks/' + entry.id} dir="auto">{entry.title}</Link>
    <div className="actions">
      <span className={entry.priority === 'Urgent' ? 'urgent' : undefined}>{entry.priority}</span>
      <span className={overdue ? 'urgent' : undefined}>{entry.due ? dayLabel(entry.due) : 'No date'}</span>
    </div>
  </li>;
}

export function Dashboard() {
  const { actor } = useWorkspace();
  const result = useResource('dashboard', async () => {
    const [subject, cards, projects, inbox] = await Promise.all([
      data<Person>(api.from('people').select('id,name,status').eq('id', actor.person).maybeSingle()),
      data<TaskSummary[]>(api.from('my_tasks').select('id,title,due,priority,version')),
      data<ProjectSummary[]>(api.from('projects').select('id,name,slug,status,archived_at').is('archived_at', null).order('name')),
      data<{ id: string }[]>(api.from('inbox').select('id').is('read_at', null)),
    ]);
    return { subject, cards, projects, unread: inbox.length };
  });
  const info = result.value;
  if (!info) return <Page title={en.home}><Status error={result.error} retry={result.retry} /></Page>;

  const groups = taskGroups(info.cards);
  const next = groups.slice(0, 3).flatMap(group => group.entries).slice(0, 6);
  const active = info.projects.filter(project => project.status === 'Active');
  return <Page title={en.home} intro={info.subject?.name} actions={<Link className="button primary" to="/me/tasks">Open My tasks</Link>}>
    <section className="stats" aria-label="Work summary">
      <div className="stat"><span className="figure">{info.cards.length}</span><p>Open assignments</p></div>
      <div className="stat"><span className={'figure ' + (groups[0].entries.length ? 'urgent' : '')}>{groups[0].entries.length}</span><p>Overdue</p></div>
      <div className="stat"><span className="figure">{active.length}</span><p>Active projects</p></div>
      <div className="stat"><span className="figure">{info.unread}</span><p>Unread notifications</p></div>
    </section>
    <div className="split">
      <section className="panel">
        <h2>Due this week</h2>
        {next.length ? <ul className="unstyled">{next.map(entry => <TaskRow entry={entry} key={entry.id} />)}</ul>
          : <Empty title="Nothing due this week." />}
      </section>
      <section className="panel surface">
        <h2>Active projects</h2>
        {active.length ? <ul className="unstyled">{active.map(project => <li key={project.id} className="row">
          <Link to={'/projects/' + project.id} className="row-title" dir="auto">{project.name}</Link>
        </li>)}</ul> : <Empty title="No active projects." />}
        <p><Link to="/projects">Browse projects</Link></p>
      </section>
    </div>
    {result.error && <Status error={result.error} retry={result.retry} />}
  </Page>;
}

export function MyTasks() {
  const result = useResource('my-tasks', async () => {
    const [engineering, helpers] = await Promise.all([
      data<TaskSummary[]>(api.from('my_tasks').select('*')),
      rpc<TaskSummary[]>('helper_assignments'),
    ]);
    return [...engineering, ...helpers];
  });
  const [query, setQuery] = useSearchParams();
  const priority = query.get('priority') || '';
  useEffect(() => { void rpc('record_work_view').catch(() => {}); }, []);
  const entries = result.value?.filter(item => !priority || item.priority === priority);
  return <Page title={en.taskTitle}>
    <div className="filters">
      <label>Priority<select value={priority} onChange={event => setQuery(event.target.value ? { priority: event.target.value } : {})}>
        <option value="">All priorities</option>
        {priorities.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <button onClick={() => setQuery({})}>Clear filters</button>
    </div>
    {!entries ? <Status error={result.error} retry={result.retry} />
      : !entries.length ? <Empty title={priority ? 'No assignments match these filters.' : en.noAssignment}>
        <Link to="/projects">Browse projects</Link>
      </Empty> : taskGroups(entries).map(group => <section className="group" key={group.label}>
        <h2>{group.label}</h2>
        {group.entries.length ? <ul className="unstyled">{group.entries.map(entry => <TaskRow entry={entry} key={entry.id} />)}</ul>
          : <p>No tasks</p>}
      </section>)}
  </Page>;
}

export function Inbox() {
  const result = useResource('inbox', () => data<Notice[]>(
    api.from('inbox').select('id,kind,target_type,target_id,read_at,created_at').order('created_at', { ascending: false }).limit(100),
  ));
  const change = useMutation();
  const [all, setAll] = useState(false);
  const notices = result.value?.filter(entry => all || !entry.read_at);
  return <Page title={en.inboxTitle}>
    <div className="actions">
      <button aria-pressed={!all} onClick={() => setAll(false)}>Unread</button>
      <button aria-pressed={all} onClick={() => setAll(true)}>All</button>
    </div>
    <InlineError>{change.error}</InlineError>
    {!notices ? <Status error={result.error} retry={result.retry} /> : notices.length ? <ul className="unstyled">
      {notices.map(entry => <li className="row" key={entry.id}>
        {entry.target_type === 'task' ? <Link to={'/tasks/' + entry.target_id}>
          {en.templates[entry.kind as keyof typeof en.templates] || 'Open task'}
        </Link> : entry.target_type === 'company' ? <Link to={'/club/sponsors/' + entry.target_id}>Sponsor follow-up due</Link>
          : entry.target_type === 'application' ? <Link to={'/club/recruitment/' + entry.target_id}>New application to review</Link>
          : entry.target_type === 'request' ? <Link to={'/requests/' + entry.target_id}>Purchase request update</Link>
          : entry.target_type === 'loan' ? <Link to="/me/loans">Loan return reminder</Link>
          : entry.target_type === 'item' ? <Link to={'/inventory/' + entry.target_id}>Low stock</Link>
          : <span>Axis update</span>}
        <div className="actions">
          <button disabled={change.busy} onClick={() => void change.run(() => rpc('edit_inbox', {
            entry_id: entry.id, change: entry.read_at ? 'unread' : 'read',
          }))}>{entry.read_at ? 'Mark unread' : 'Mark read'}</button>
          <button disabled={change.busy} onClick={() => void change.run(() => rpc('edit_inbox', {
            entry_id: entry.id, change: 'dismiss',
          }))}>Dismiss</button>
        </div>
      </li>)}
    </ul> : <Empty title="Caught up." />}
  </Page>;
}

export function Directory() {
  const { actor } = useWorkspace();
  const { personId } = useParams();
  const [query, setQuery] = useSearchParams();
  const filterName = query.get('name') || '';
  const filterTeam = query.get('team') || '';
  const filterProject = query.get('project') || '';
  const result = useResource('directory:' + personId, async () => {
    const [people, profiles, projects, memberships] = await Promise.all([
      data<Person[]>(api.from('people').select('id,name,status').eq('kind', 'internal').order('name')),
      data<Profile[]>(api.from('profiles').select('person,major,grad_year,team,skills')),
      data<ProjectSummary[]>(api.from('projects').select('id,name,slug,status,archived_at').order('name')),
      data<{ person: string; project: string }[]>(api.from('memberships').select('person,project').is('end', null)),
    ]);
    if (!actor.board || !personId) return { people, profiles, projects, memberships, email: null, phone: null };
    const [identity, phone] = await Promise.all([
      data<{ email: string } | null>(api.from('identities').select('email').eq('person', personId).maybeSingle()),
      data<{ phone: string } | null>(api.from('phones').select('phone').eq('person', personId).maybeSingle()),
    ]);
    return { people, profiles, projects, memberships, email: identity?.email, phone: phone?.phone };
  });
  if (!result.value) return <Page title={en.members}><Status error={result.error} retry={result.retry} /></Page>;
  const { people, profiles, projects, memberships, email, phone } = result.value;
  const person = people.find(entry => entry.id === personId);
  if (personId && !person) return <Unavailable />;
  if (person) {
    const profile = profiles.find(entry => entry.person === person.id);
    return <Page title={person.name} actions={<CopyLink />}>
      <dl>
        <dt>Team</dt><dd>{profile?.team || 'No team assigned'}</dd>
        <dt>Major</dt><dd>{profile?.major || '—'}</dd>
        <dt>Graduation year</dt><dd>{profile?.grad_year || '—'}</dd>
        <dt>Skills</dt><dd>{profile?.skills.join(', ') || '—'}</dd>
        {actor.board && <><dt>Email</dt><dd>{email || '—'}</dd><dt>Phone</dt><dd>{phone || '—'}</dd></>}
      </dl>
      <h2>Projects</h2>
      <ul>{memberships.filter(row => row.person === person.id).map(row => <li key={row.project}>
        <Link to={'/projects/' + row.project}>{projects.find(project => project.id === row.project)?.name || 'Project'}</Link>
      </li>)}</ul>
      <Link to="/members">Back to directory</Link>
    </Page>;
  }
  const teams = [...new Set(profiles.flatMap(profile => profile.team ? [profile.team] : []))].sort();
  const matching = people.filter(entry => entry.name.toLowerCase().includes(filterName.toLowerCase())
    && (!filterTeam || profiles.some(profile => profile.person === entry.id && profile.team === filterTeam))
    && (!filterProject || memberships.some(row => row.person === entry.id && row.project === filterProject)));
  return <Page title={en.members}>
    <div className="filters">
      <label>Name<input type="search" value={filterName} onChange={event =>
        setQuery({ name: event.target.value, team: filterTeam, project: filterProject })} /></label>
      <label>Team<select value={filterTeam} onChange={event =>
        setQuery({ name: filterName, team: event.target.value, project: filterProject })}>
        <option value="">All teams</option>{teams.map(team => <option key={team}>{team}</option>)}
      </select></label>
      <label>Project<select value={filterProject} onChange={event =>
        setQuery({ name: filterName, team: filterTeam, project: event.target.value })}>
        <option value="">All projects</option>
        {projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></label>
      <button onClick={() => setQuery({})}>Clear filters</button>
    </div>
    {matching.length ? <ul className="unstyled">
      {matching.map(entry => <li className="row" key={entry.id}>
        <Link to={'/members/' + entry.id} className="row-title">{entry.name}</Link>
        <span>{entry.status === 'Alumni' ? 'Alumni' : profiles.find(profile => profile.person === entry.id)?.team}</span>
      </li>)}
    </ul> : <Empty title="No matching members." />}
  </Page>;
}

function download(value: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([value], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const csvCell = (value: string) => '"' + (/^[\s]*[=+@-]/.test(value) ? "'" : '') + value.replaceAll('"', '""') + '"';

export function Settings() {
  const { actor } = useWorkspace();
  const result = useResource('settings', async () => {
    const [person, profile, preference, devices, identity, privacy] = await Promise.all([
      data<Person>(api.from('people').select('id,name,status').eq('id', actor.person).single()),
      rpc<Profile & { sponsor_consent: boolean; version: number }>('self_profile'),
      data<Preference>(api.from('preferences').select('digest,theme').eq('person', actor.person).single()),
      data<Device[]>(api.from('devices').select('id,auth_session,issued,expires,revoked').eq('person', actor.person).order('issued', { ascending: false })),
      data<Identity>(api.from('identities').select('id,person,email').eq('person', actor.person).single()),
      rpc<{ kind: string; requested: string; verified: string | null; completed: string | null }[]>('my_privacy_reviews'),
    ]);
    return { person, profile, preference, devices, identity, privacy };
  });
  const change = useMutation();
  const [confirmation, setConfirmation] = useState('');
  const [exportNote, setExportNote] = useState('');
  const info = result.value;
  if (!info) return <Page title={en.settings}><Status error={result.error} retry={result.retry} /></Page>;
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const gradYear = String(form.get('grad_year') || '').trim();
    void change.run(() => rpc('edit_profile', {
      display_name: form.get('name'), academic_major: form.get('major'),
      graduation_year: gradYear ? Number(gradYear) : null,
      skill_list: String(form.get('skills') || '').split(',').map(skill => skill.trim()).filter(Boolean),
      share_consent: form.has('consent'), expected_version: info!.profile.version,
    }), () => setConfirmation('Profile saved.'));
  }
  function exportData(format: 'csv' | 'json') {
    void change.run(() => rpc<Record<string, unknown>>('export_my_data'), record => {
      if (format === 'csv') {
        const rows = ['"field","value"', ...Object.entries(record).flatMap(([key, value]) => {
          if (value && typeof value === 'object' && !Array.isArray(value)) {
            return Object.entries(value).map(([child, content]) => [key + '.' + child, JSON.stringify(content)]);
          }
          return [[key, JSON.stringify(value)]];
        }).map(row => row.map(csvCell).join(','))];
        download(rows.join('\r\n'), 'axis-my-data.csv', 'text/csv;charset=utf-8');
      } else {
        download(JSON.stringify(record, null, 2), 'axis-my-data.json', 'application/json;charset=utf-8');
      }
    });
  }
  return <Page title={en.settings}>
    <InlineError>{change.error}</InlineError>
    <div className="split">
      <section className="panel">
        <h2>Profile</h2><p>{info.identity.email}</p>
        <form className="form" onSubmit={save}>
          <label>Name<input name="name" defaultValue={info.person.name} maxLength={120} required /></label>
          <div className="form-grid">
            <label>Major<input name="major" maxLength={100} defaultValue={info.profile.major || ''} /></label>
            <label>Graduation year<input type="number" name="grad_year" min={1980} max={2200} defaultValue={info.profile.grad_year ?? ''} /></label>
          </div>
          <label>Skills, separated by commas<input name="skills" defaultValue={info.profile.skills.join(', ')} maxLength={1200} /></label>
          <label><input name="consent" type="checkbox" defaultChecked={info.profile.sponsor_consent} />
            Allow the Board to share my name and contribution on approved sponsor pages</label>
          <button className="primary" disabled={change.busy}>Save profile</button>
          <p role="status">{confirmation}</p>
        </form>
      </section>
      <div>
        <section className="panel">
          <h2>Preferences</h2>
          <form className="form" onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void change.run(() => data(api.from('preferences').update({
              theme: String(form.get('theme')), digest: form.has('digest'),
            }).eq('person', actor.person)), () => setConfirmation('Preferences saved.'));
          }}>
            <label>Theme<select name="theme" defaultValue={info.preference.theme}>
              <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
            </select></label>
            <label><input type="checkbox" name="digest" defaultChecked={info.preference.digest} /> Daily email digest</label>
            <button disabled={change.busy}>Save preferences</button>
          </form>
        </section>
        <section className="panel">
          <h2>My data</h2>
          {actor.fresh ? <div className="actions">
            <button disabled={change.busy} onClick={() => exportData('json')}>Export JSON</button>
            <button disabled={change.busy} onClick={() => exportData('csv')}>Export CSV</button>
          </div> : <button disabled={change.busy} onClick={() => void change.run(async () => {
            const result = await api.functions.invoke('identity', { body: { action: 'login', email: info.identity.email } });
            if (result.error) throw new Error(en.failed);
          }, () => setExportNote('Open the link we send to confirm a new sign-in.'))}>Confirm a new sign-in</button>}
          <p aria-live="polite">{exportNote}</p>
          <button disabled={change.busy} onClick={() => void change.run(() => rpc('request_privacy_review',{
            requested_kind: 'erase',
          }),() => setExportNote('Erasure request recorded for verified Board review.'))}>Request erasure review</button>
          <ul className="unstyled">{info.privacy.map(entry => <li className="row" key={entry.requested + entry.kind}>
            <span>{entry.kind === 'erase' ? 'Erasure request' : 'Export request'}</span>
            <span>{entry.completed ? 'Complete' : entry.verified ? 'Identity verified' : 'Awaiting verification'}</span>
          </li>)}</ul>
        </section>
      </div>
    </div>
    <section className="panel">
      <h2>Devices</h2>
      <ul className="unstyled">{info.devices.map(device => <li className="row" key={device.id}>
        <span>Signed in {new Date(device.issued).toLocaleString('en-GB', { timeZone: clubTimeZone(new Date(device.issued)) })}</span>
        {device.revoked ? <span>Revoked</span> : <button disabled={change.busy}
          onClick={() => void change.run(() => rpc('revoke_device', { device_id: device.id }))}>Revoke device</button>}
      </li>)}</ul>
    </section>
  </Page>;
}

const labels: Record<string, string> = {
  people: 'People and invitations', privacy: 'Privacy review', audit: 'Activity log', trash: 'Trash', health: 'Health', handover: 'Handover',
};
type AuditEntry = { id: string; action: string; object_type: string; created_at: string };
type TrashEntry = { kind: string; object_id: string; removed: string; expires: string; version: number };
type InviteEntry = { id: string; identity: string; delivery: string; expires: string; accepted: string | null };

export function Admin() {
  const { section = 'people' } = useParams();
  const title = labels[section];
  if (!title) return <Unavailable />;
  return <Page title={title}>
    <nav className="tabs" aria-label="Administration">{Object.entries(labels).map(([key, label]) =>
      <NavLink key={key} to={'/club/admin/' + key}>{label}</NavLink>)}</nav>
    {section === 'people' && <PeopleAdmin />}
    {section === 'privacy' && <PrivacyAdmin />}
    {section === 'audit' && <Audit />}
    {section === 'trash' && <Trash />}
    {section === 'health' && <Health />}
    {section === 'handover' && <section className="panel">
      <h2>New Board handover</h2>
      <ol>
        <li>Confirm club custodians, recovery accounts and MFA.</li>
        <li>Transfer GitHub, Supabase, Netlify, Cloudflare and Resend access.</li>
        <li>Restore an encrypted snapshot in an isolated project and reconcile permissions.</li>
        <li>Record the drill, revoke outgoing access and rotate credentials.</li>
      </ol>
    </section>}
  </Page>;
}

function PeopleAdmin() {
  const { actor } = useWorkspace();
  const change = useMutation();
  const result = useResource('admin people', async () => {
    const [people, identities, invites] = await Promise.all([
      data<Person[]>(api.from('people').select('id,name,status').eq('kind', 'internal').order('name')),
      data<Identity[]>(api.from('identities').select('id,person,email').order('email')),
      data<InviteEntry[]>(api.from('invites').select('id,identity,delivery,expires,accepted').order('expires', { ascending: false }).limit(100)),
    ]);
    return { people, identities, invites };
  });
  const [status, setStatus] = useState('');
  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void change.run(async () => {
      const result = await api.functions.invoke('identity', { body: {
        action: 'invite', email: form.get('email'), display_name: form.get('name'), role: form.get('role'),
        office: form.get('role') === 'Board' ? form.get('office') : null,
      } });
      if (result.error) throw new Error('Review the address and confirm a fresh sign-in before trying again.');
      return result.data as { sent: boolean };
    }, delivery => setStatus(delivery.sent ? 'Invitation sent.' : 'Invitation saved. Check delivery before retrying.'));
  }
  return <div className="split">
    <section className="panel"><h2>Invite a member</h2>
      {!actor.fresh && <p>Confirm a fresh sign-in in Settings before changing access.</p>}
      <form className="form" onSubmit={invite}>
        <label>Name<input name="name" required maxLength={120} /></label>
        <label>Email<input name="email" type="email" required maxLength={254} /></label>
        <label>Role<select name="role"><option>Member</option><option>Advisor</option><option>Board</option></select></label>
        <label>Office for Board members<select name="office">
          {officeNames.map(office => <option key={office}>{office}</option>)}
        </select></label>
        <button className="primary" disabled={!actor.fresh || change.busy}>Send invitation</button>
      </form>
      <p role="status">{status}</p><InlineError>{change.error}</InlineError>
      {result.value && <form className="form" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void change.run(() => form.get('operation') === 'retire'
          ? rpc('retire_member', { member_id: form.get('member'), caretaker: form.get('caretaker') || null })
          : rpc('change_role', { member_id: form.get('member'), role_name: form.get('role'),
            office_name: form.get('role') === 'Board' ? form.get('office') : null, active: form.get('operation') === 'grant' }),
          () => setStatus('Access updated.'));
      }}>
        <h2>Change access</h2>
        <label>Person<select name="member" required><option value="">Select a person</option>
          {result.value.people.filter(person => person.status === 'Active').map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select></label>
        <label>Action<select name="operation"><option value="grant">Grant role</option>
          <option value="remove">Remove role</option><option value="retire">Mark as Alumni</option></select></label>
        <label>Role<select name="role"><option>Member</option><option>Advisor</option><option>Board</option></select></label>
        <label>Board office<select name="office">{officeNames.map(office => <option key={office}>{office}</option>)}</select></label>
        <label>Replacement project lead, if leaving<select name="caretaker"><option value="">No replacement needed</option>
          {result.value.people.filter(person => person.status === 'Active').map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
        </select></label>
        <button disabled={!actor.fresh || change.busy}>Update access</button>
      </form>}
    </section>
    <section className="panel"><h2>Invitations</h2>
      {!result.value ? <Status error={result.error} retry={result.retry} /> : result.value.invites.length ?
        <ul className="unstyled">{result.value.invites.map(entry => <li className="row" key={entry.id}>
          <span>{result.value!.identities.find(item => item.id === entry.identity)?.email || 'Unavailable'}</span>
          <span>{entry.accepted ? 'Accepted' : entry.delivery}</span>
        </li>)}</ul> : <Empty title="No pending invitations." />}
    </section>
  </div>;
}

function Audit() {
  const result = useResource('audit', () => data<AuditEntry[]>(
    api.from('audit').select('id,action,object_type,created_at').order('created_at', { ascending: false }).limit(100),
  ));
  if (!result.value) return <Status error={result.error} retry={result.retry} />;
  return result.value.length ? <ul className="unstyled">{result.value.map(entry => <li key={entry.id} className="row">
    <span>{entry.action} · {entry.object_type.replaceAll('_', ' ')}</span>
    <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString('en-GB', { timeZone: clubTimeZone(new Date(entry.created_at)) })}</time>
  </li>)}</ul> : <Empty title="No activity recorded." />;
}

function Trash() {
  const result = useResource('trash', () => rpc<TrashEntry[]>('trash_list'));
  const change = useMutation();
  if (!result.value) return <Status error={result.error} retry={result.retry} />;
  return <>
    <InlineError>{change.error}</InlineError>
    {result.value.length ? <ul className="unstyled">{result.value.map(entry => <li key={entry.object_id} className="row">
      <span>{entry.kind.replaceAll('_', ' ')} · Removed {dayLabel(entry.removed.slice(0, 10))}</span>
      <button disabled={change.busy} onClick={() => void change.run(() => rpc('restore_work', {
        object_type: entry.kind, object_id: entry.object_id, expected: entry.version,
      }))}>Restore</button>
    </li>)}</ul> : <Empty title="Nothing in trash." />}
  </>;
}

function Health() {
  const result = useResource('health', () => rpc<{
    board_ready: boolean; failed_deliveries: number; last_digest: string | null; last_backup: string | null;
  }>('axis_health'));
  if (!result.value) return <Status error={result.error} retry={result.retry} />;
  function freshness(value: string | null) {
    if (!value) return 'Unknown';
    return Date.now() - Date.parse(value) > 93_600_000 ? 'Stale · ' + value.slice(0, 10) : value.slice(0, 10);
  }
  return <section className="panel"><dl>
    <dt>Club board</dt><dd>{result.value.board_ready ? 'Available' : 'Unavailable'}</dd>
    <dt>Failed deliveries</dt><dd>{result.value.failed_deliveries}</dd>
    <dt>Last digest</dt><dd>{freshness(result.value.last_digest)}</dd>
    <dt>Last verified backup</dt><dd>{freshness(result.value.last_backup)}</dd>
  </dl></section>;
}

function PrivacyAdmin() {
  const { actor } = useWorkspace();
  const change = useMutation();
  const review = useResource('privacy admin',async () => {
    const [cases,people] = await Promise.all([
      data<{ id: string; person: string; kind: string; requested: string; verified: string | null }[]>(
        api.from('privacy_cases').select('id,person,kind,requested,verified').is('completed',null).order('requested'),
      ),
      data<Person[]>(api.from('people').select('id,name,status').eq('kind','internal').order('name')),
    ]);
    return { cases,people };
  });
  if (!review.value) return <Status error={review.error} retry={review.retry} />;
  return <section className="panel">
    <h2>Open privacy requests</h2><InlineError>{change.error}</InlineError>
    {review.value.cases.length ? review.value.cases.map(entry => <article className="panel" key={entry.id}>
      <h3>{review.value!.people.find(person => person.id === entry.person)?.name || 'Member'} · {entry.kind}</h3>
      {entry.verified ? <p>Identity verified. Follow the club privacy process for completion.</p>
        : <form className="form" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void change.run(() => rpc('verify_privacy_review',{ case_id: entry.id,verification_ref: form.get('evidence') }));
        }}>
          <label>Verification reference<input name="evidence" required maxLength={150} /></label>
          <button disabled={!actor.fresh || change.busy}>Record verification</button>
        </form>}
    </article>) : <Empty title="No open privacy requests." />}
  </section>;
}
