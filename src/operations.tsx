import { useRef, useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { CopyLink, Empty, InlineError, Markdown, Page, Status, Unavailable } from './components.tsx';
import { api, data, rpc, useMutation, useResource, useWorkspace } from './data.ts';
import { PrivateImage, uploadImage } from './media.tsx';
import { localDay } from './domain.ts';
import { csvRows } from '../supabase/functions/_shared/csv.ts';

type Person = { id: string; name: string };
type CalendarEntry = { id: string; title: string; starts: string; ends: string; room: string; sequence: number; cancelled: boolean };
type EventRow = Omit<CalendarEntry, 'cancelled'> & { organiser: string; audience: string; expected: number; budget: number;
  status: string; attended: number | null; report: string | null; version: number; approved_at: string | null };
type Meeting = { id: string; held: string; agenda: string; minutes: string; board_only: boolean; version: number };
type Company = { id: string; name: string; sector: string | null; stage: string; package: string | null; offer: number | null;
  terms: string | null; owner: string; follow_up: string | null; notes: string; version: number };
const eventStates = ['Idea','Planning','Approved','Done','Cancelled'];
const companyStages = ['To contact','Emailed','Replied','Meeting','Negotiating','Signed','Declined'];
const teams = ['Mechanical','Electronics','Software','Design','Outreach'];
const localFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Casablanca', dateStyle: 'medium', timeStyle: 'short' });

export function cents(value: FormDataEntryValue | null) {
  const amount = String(value || '0');
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(amount)) throw new Error('Enter a MAD amount with up to two decimals.');
  const [whole, decimals = ''] = amount.split('.');
  return Number(whole) * 100 + Number(decimals.padEnd(2, '0'));
}

export function mad(amount: number) {
  return (amount / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' MAD';
}

function localValue(instant: string) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(instant));
  const fields = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return fields.year + '-' + fields.month + '-' + fields.day + 'T' + fields.hour + ':' + fields.minute;
}

function utcValue(value: FormDataEntryValue | null) {
  const date = new Date(String(value) + ':00Z');
  if (!Number.isFinite(date.getTime())) throw new Error('Enter a valid date and time.');
  const matches = [0, 1].map(offset => new Date(date.getTime() - offset * 3_600_000).toISOString())
    .filter(candidate => localValue(candidate) === value);
  if (matches.length !== 1) throw new Error('Choose a time outside the Casablanca clock-change hour.');
  return matches[0];
}

function asFile(body: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function iCalendar(entry: CalendarEntry) {
  const clean = (text: string) => text.replaceAll('\\', '\\\\').replaceAll('\r', '').replaceAll('\n', '\\n')
    .replaceAll(';', '\\;').replaceAll(',', '\\,');
  const stamp = (value: string) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  return [
    'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//AUI Robotics Club//Axis//EN',
    'METHOD:' + (entry.cancelled ? 'CANCEL' : 'PUBLISH'),'BEGIN:VEVENT',
    'UID:' + entry.id + '@axis.auirobotics.com','DTSTAMP:' + stamp(new Date().toISOString()),
    'DTSTART:' + stamp(entry.starts),'DTEND:' + stamp(entry.ends),
    'SEQUENCE:' + entry.sequence, 'SUMMARY:' + clean(entry.title),'LOCATION:' + clean(entry.room),
    'STATUS:' + (entry.cancelled ? 'CANCELLED' : 'CONFIRMED'),'END:VEVENT','END:VCALENDAR','',
  ].join('\r\n');
}

function CalendarExport({ entry }: { entry: CalendarEntry }) {
  return <button type="button" onClick={() => asFile(iCalendar(entry), 'axis-event.ics', 'text/calendar;charset=utf-8')}>Download calendar file</button>;
}

export function Calendar() {
  const result = useResource('event calendar', () => rpc<CalendarEntry[]>('event_calendar'));
  const [month, setMonth] = useState(localDay().slice(0, 7));
  const items = result.value?.filter(entry => !month || localValue(entry.starts).startsWith(month));
  return <Page title="Calendar">
    <div className="filters"><label>Month<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label>
      <button onClick={() => setMonth(localDay().slice(0, 7))}>This month</button></div>
    {!items ? <Status error={result.error} retry={result.retry} /> : items.length ? <ul className="unstyled">
      {items.map(entry => <li key={entry.id} className="row"><div>
        <strong>{entry.title}</strong><p>{localFormat.format(new Date(entry.starts))} · {entry.room}{entry.cancelled ? ' · Cancelled' : ''}</p>
      </div><CalendarExport entry={entry} /></li>)}
    </ul> : <Empty title="No visible events this month." />}
  </Page>;
}

export function Events({ history, templates }: { history?: boolean; templates?: boolean }) {
  const { eventId } = useParams();
  const navigate = useNavigate();
  const change = useMutation();
  const creationKey = useRef(crypto.randomUUID());
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [after, setAfter] = useState('');
  const [before, setBefore] = useState('');
  const [draftNote, setDraftNote] = useState('');
  const result = useResource('events:' + (eventId || '') + ':' + Boolean(templates), async () => {
    const [events, people, activeTemplate, boards, photos] = await Promise.all([
      data<EventRow[]>(api.from('events').select('*').order('starts')),
      data<Person[]>(api.from('people').select('id,name').eq('kind','internal').eq('status','Active').order('name')),
      data<{ title: string; steps: string[] } | null>(api.from('event_templates').select('title,steps').eq('active',true).maybeSingle()),
      data<{ id: string; event: string }[]>(api.from('boards').select('id,event').eq('kind','event')),
      eventId && eventId !== 'new' ? data<{ id: string; image: string }[]>(
        api.from('galleries').select('id,image').eq('event',eventId),
      ) : Promise.resolve([]),
    ]);
    return { events, people, activeTemplate, boards, photos };
  });
  if (!result.value) return <Page title="Events"><Status error={result.error} retry={result.retry} /></Page>;
  const { events, people, activeTemplate, boards, photos } = result.value;
  const entry = events.find(item => item.id === eventId);
  const newEvent = eventId === 'new';
  const tabs = <nav className="tabs" aria-label="Event sections">
    <NavLink to="/club/events" end>Upcoming</NavLink><NavLink to="/club/events/history">History</NavLink>
    <NavLink to="/club/events/template">Template</NavLink>
  </nav>;
  if (templates) return <Page title="Event template">{tabs}
    <InlineError>{change.error}</InlineError>
    <form className="form" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void change.run(() => rpc('save_event_template', {
        template_title: form.get('title'), ordered_steps: String(form.get('steps') || '').split('\n').map(step => step.trim()).filter(Boolean),
      }));
    }}>
      <label>Template name<input name="title" required defaultValue={activeTemplate?.title} maxLength={140} /></label>
      <label>One step per line<textarea name="steps" required defaultValue={activeTemplate?.steps.join('\n')} rows={12} /></label>
      <button className="primary" disabled={change.busy}>Save template revision</button>
    </form>
  </Page>;
  if (eventId && !entry && !newEvent) return <Unavailable />;
  if (entry || newEvent) {
    const roomTo = import.meta.env.VITE_AXIS_ROOM_RECIPIENT;
    const booking = entry ? [
      entry.title, localFormat.format(new Date(entry.starts)) + ' to ' + localFormat.format(new Date(entry.ends)),
      'Room: ' + entry.room, 'Expected attendance: ' + entry.expected,
    ].join('\n') : '';
    const parent = boards.find(board => board.event === entry?.id);
    return <Page title={entry?.title || 'New event'} actions={entry && <CopyLink />}>{tabs}
      <InlineError>{change.error}</InlineError>
      <div className="split">
        <form className="form panel" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void change.run(async () => rpc<string>('save_event', {
            event_id: entry?.id || creationKey.current, expected_version: entry?.version || null, details: {
              title: form.get('title'), starts: utcValue(form.get('starts')), ends: utcValue(form.get('ends')),
              room: form.get('room'), organiser: form.get('organiser'), audience: form.get('audience'),
              expected: Number(form.get('expected')), budget: cents(form.get('budget')), status: form.get('status'),
              attended: form.get('attended') ? Number(form.get('attended')) : null, report: form.get('report') || null,
            },
          }), id => navigate('/club/events/' + id));
        }}>
          <label>Title<input name="title" required maxLength={180} defaultValue={entry?.title} /></label>
          <div className="form-grid">
            <label>Starts, Casablanca time<input name="starts" type="datetime-local" required defaultValue={entry && localValue(entry.starts)} /></label>
            <label>Ends, Casablanca time<input name="ends" type="datetime-local" required defaultValue={entry && localValue(entry.ends)} /></label>
            <label>Room<input name="room" required maxLength={160} defaultValue={entry?.room} /></label>
            <label>Organiser<select name="organiser" required defaultValue={entry?.organiser || ''}>
              <option value="">Select an organiser</option>{people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select></label>
            <label>Audience<input name="audience" maxLength={400} defaultValue={entry?.audience} /></label>
            <label>Expected attendance<input name="expected" type="number" min={0} required defaultValue={entry?.expected || 0} /></label>
            <label>Planning budget, MAD<input name="budget" type="number" min={0} step=".01" required defaultValue={(entry?.budget || 0) / 100} /></label>
            <label>Status<select name="status" defaultValue={entry?.status || 'Planning'}>
              {(entry ? eventStates : eventStates.slice(0,2)).map(state => <option key={state}>{state}</option>)}
            </select></label>
            {entry && <label>Attendance<input name="attended" type="number" min={0} defaultValue={entry.attended ?? ''} /></label>}
          </div>
          {entry && <label>Report link<input name="report" type="url" defaultValue={entry.report || ''} /></label>}
          <button className="primary" disabled={change.busy}>{entry ? 'Save event' : 'Create event and board'}</button>
        </form>
        {entry && <section className="panel"><h2>Event coordination</h2>
          {entry.approved_at && <p>Approved {localFormat.format(new Date(entry.approved_at))}</p>}
          {parent && <p><Link to={'/boards/' + parent.id}>Open event tasks</Link></p>}
          <CalendarExport entry={{ ...entry, cancelled: entry.status === 'Cancelled' }} />
          <p>{roomTo && <a href={'mailto:' + roomTo + '?subject=' + encodeURIComponent('Room booking · ' + entry.title)
            + '&body=' + encodeURIComponent(booking)}>Draft room booking email</a>}</p>
          <button onClick={() => void navigator.clipboard.writeText(booking).then(() => setDraftNote('Draft copied.'))
            .catch(() => setDraftNote(booking))}>Copy room booking draft</button>
          <p aria-live="polite">{draftNote}</p>
          <h2>Event photos</h2>
          {photos.map(photo => <figure key={photo.id} className="media-preview">
            <PrivateImage id={photo.image} alt={entry.title + ' event photo'} />
          </figure>)}
          <form className="form" onSubmit={event => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = new FormData(form);
            const file = values.get('photo');
            if (file instanceof File && values.has('verified')) void change.run(async () => {
              const image = await uploadImage(file,'event',entry.id,String(values.get('alt')));
              await rpc('record_image_release',{ image_id: image,sponsor_ok: false,public_ok: false,
                evidence: values.get('evidence'),subjects: [] });
            },() => form.reset());
          }}>
            <label>Event photo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
            <label>Image description<input name="alt" maxLength={500} required /></label>
            <label>Consent evidence reference<input name="evidence" maxLength={500} required /></label>
            <label><input name="verified" type="checkbox" required /> Consent for internal use recorded</label>
            <button disabled={change.busy}>Upload photo</button>
          </form>
        </section>}
      </div>
    </Page>;
  }
  const visible = events.filter(item => {
    const day = localValue(item.starts).slice(0,10);
    const past = day < localDay() || ['Done','Cancelled'].includes(item.status);
    const organiser = people.find(person => person.id === item.organiser)?.name || '';
    return past === Boolean(history) && (!filter || item.status === filter) && (!after || day >= after) && (!before || day <= before)
      && [item.title,item.room,organiser].some(value => value.toLowerCase().includes(search.toLowerCase()));
  });
  return <Page title={history ? 'Event history' : 'Events'} actions={<Link className="button primary" to="/club/events/new">New event</Link>}>
    {tabs}<div className="filters">
      <label>Search<input value={search} onChange={event => setSearch(event.target.value)} /></label>
      <label>Status<select value={filter} onChange={event => setFilter(event.target.value)}><option value="">All</option>
        {eventStates.map(state => <option key={state}>{state}</option>)}</select></label>
      <label>From<input type="date" value={after} onChange={event => setAfter(event.target.value)} /></label>
      <label>Through<input type="date" value={before} onChange={event => setBefore(event.target.value)} /></label>
    </div>
    {visible.length ? <ul className="unstyled">{visible.map(item => <li className="row" key={item.id}>
      <Link to={'/club/events/' + item.id}>{item.title}</Link><span>{localFormat.format(new Date(item.starts))} · {item.status}</span>
    </li>)}</ul> : <Empty title="No events match." />}
  </Page>;
}

type Helper = { id: string; title: string; body: string; due: string | null; blocked: boolean; reason: string | null;
  status: string; version: number; checks: { id: string; body: string; checked: boolean; version: number }[];
  comments: { body: string; created_at: string }[] };

export function HelperTask({ taskId }: { taskId: string }) {
  const info = useResource('helper task:' + taskId, () => rpc<Helper | null>('helper_task', { task_id: taskId }));
  const change = useMutation();
  if (info.value === null) return <Unavailable />;
  if (!info.value) return <Status error={info.error} retry={info.retry} />;
  const card = info.value;
  const update = (fields: Record<string, unknown>) =>
    rpc('helper_progress', { task_id: taskId, change: fields, expected: card.version });
  return <Page title={card.title} actions={<CopyLink />}>
    <InlineError>{change.error}</InlineError><section className="panel"><Markdown source={card.body} /></section>
    <form className="panel form" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void change.run(() => update({ status: fields.get('status'), blocked: fields.has('blocked'), reason: fields.get('reason') }));
    }}>
      <label>Status<select name="status" defaultValue={card.status === 'backlog' ? 'todo' : card.status}>
        <option value="todo">To do</option><option value="doing">In progress</option>
        <option value="review">Review</option><option value="done">Done</option>
      </select></label>
      <label><input name="blocked" type="checkbox" defaultChecked={card.blocked} /> Blocked</label>
      <label>Blocked reason<input name="reason" defaultValue={card.reason || ''} /></label>
      <button disabled={change.busy}>Save progress</button>
    </form>
    <section className="panel"><h2>Checklist</h2><ul className="unstyled">{card.checks.map(item =>
      <li key={item.id} className="row"><label><input type="checkbox" checked={item.checked} disabled={change.busy}
        onChange={event => void change.run(() => update({ check: item.id, check_version: item.version, checked: event.target.checked }))} /> {item.body}</label></li>)}
    </ul></section>
    <section className="panel"><h2>Comments</h2>
      <ul className="unstyled">{card.comments.map((comment,index) =>
        <li key={comment.created_at + index} className="row"><Markdown source={comment.body} /></li>)}</ul>
      <form className="form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const comment = new FormData(form).get('comment');
        void change.run(() => update({ comment }), () => form.reset());
      }}><label>Comment<textarea name="comment" required maxLength={8000} /></label><button disabled={change.busy}>Post comment</button></form>
    </section>
  </Page>;
}

type Attendance = { id: string; person: string; present: boolean };
type Decision = { id: string; body: string; action_task: string | null };

export function Meetings({ club }: { club?: boolean }) {
  const { actor } = useWorkspace();
  const { meetingId } = useParams();
  const navigate = useNavigate();
  const change = useMutation();
  const result = useResource('meetings:' + (meetingId || ''), async () => {
    const [meetings, people, attendees, decisions, lanes] = await Promise.all([
      data<Meeting[]>(api.from('meetings').select('*').order('held', { ascending: false })),
      actor.board ? data<Person[]>(api.from('people').select('id,name').eq('status','Active').eq('kind','internal').order('name')) : Promise.resolve([]),
      data<Attendance[]>(api.from('attendance').select('id,person,present').eq('meeting',meetingId && meetingId !== 'new' ? meetingId : '00000000-0000-0000-0000-000000000000')),
      meetingId && meetingId !== 'new' ? rpc<Decision[]>('meeting_decisions',{ meeting_id: meetingId }) : Promise.resolve([]),
      actor.board ? data<{ id: string; name: string; boards: { kind: string }[] }[]>(api.from('board_columns')
        .select('id,name,boards!inner(kind)').eq('semantic','todo')) : Promise.resolve([]),
    ]);
    return { meetings, people, attendees, decisions, lanes };
  });
  if (!result.value) return <Page title="Meetings"><Status error={result.error} retry={result.retry} /></Page>;
  const { meetings, people, attendees, decisions, lanes } = result.value;
  const record = meetings.find(item => item.id === meetingId);
  const creating = meetingId === 'new' && actor.board;
  if (meetingId && !record && !creating) return <Unavailable />;
  if (!record && !creating) return <Page title={club ? 'Meetings' : 'My meetings'} actions={club &&
    <Link className="button primary" to="/club/meetings/new">New meeting</Link>}>
    {meetings.length ? <ul className="unstyled">{meetings.map(item => <li className="row" key={item.id}>
      <Link to={'/meetings/' + item.id}>{localFormat.format(new Date(item.held))}</Link><span>{item.board_only ? 'Board only' : 'Attendees'}</span>
    </li>)}</ul> : <Empty title="No visible meetings." />}
  </Page>;
  function submit(event: FormEvent<HTMLFormElement>, action: (fields: FormData) => Promise<unknown>) {
    event.preventDefault();
    const form = event.currentTarget;
    void change.run(() => action(new FormData(form)), () => form.reset());
  }
  return <Page title={record ? localFormat.format(new Date(record.held)) : 'New meeting'} actions={record && <CopyLink />}>
    <InlineError>{change.error}</InlineError>
    {record && <div className="split">
      <section className="panel"><h2>Agenda</h2><Markdown source={record.agenda} /></section>
      <section className="panel"><h2>Minutes</h2><Markdown source={record.minutes} /></section>
    </div>}
    {actor.board && <form className="panel form" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      void change.run(async () => rpc<string>('save_meeting', {
        meeting_id: record?.id || null, expected: record?.version || null, attendee_ids: form.getAll('attendees'),
        details: { held: utcValue(form.get('held')), agenda: form.get('agenda'),
          minutes: form.get('minutes'), board_only: form.has('board_only') },
      }), id => navigate('/meetings/' + id));
    }}>
      <h2>{record ? 'Edit meeting' : 'Meeting details'}</h2>
      <label>Time in Casablanca<input name="held" type="datetime-local" required defaultValue={record && localValue(record.held)} /></label>
      <label>Agenda<textarea name="agenda" required maxLength={10000} defaultValue={record?.agenda} /></label>
      <label>Minutes<textarea name="minutes" maxLength={25000} defaultValue={record?.minutes} /></label>
      <label><input name="board_only" type="checkbox" defaultChecked={record?.board_only ?? true} /> Board only</label>
      <label>Attendees<select name="attendees" multiple defaultValue={attendees.map(item => item.person)}>
        {people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>
      <button className="primary" disabled={change.busy}>Save meeting</button>
    </form>}
    {record && <section className="panel">
      <h2>Decisions</h2>
      {actor.board && <ul className="unstyled">{attendees.map(entry => <li className="row" key={entry.id}>
        <label><input type="checkbox" checked={entry.present} disabled={change.busy} onChange={event =>
          void change.run(() => data(api.from('attendance').update({ present: event.target.checked }).eq('id',entry.id)))} />
        {people.find(person => person.id === entry.person)?.name}</label>
      </li>)}</ul>}
      {decisions.map(item => <article key={item.id} className="panel"><Markdown source={item.body} />
        {item.action_task ? <Link to={'/tasks/' + item.action_task}>Open linked task</Link> : actor.board &&
          <details><summary>Convert to task</summary><form className="form" onSubmit={event => submit(event, fields => rpc('convert_decision', {
            decision_id: item.id, lane_id: fields.get('lane'), title_text: fields.get('title'),
            instructions: fields.get('instructions'), due_on: fields.get('due') || null, assignees: fields.getAll('assignee'),
            reviewed: fields.has('reviewed'),
          }))}>
            <label>Neutral task title<input name="title" required maxLength={200} /></label>
            <label>Instructions<textarea name="instructions" maxLength={24000} /></label>
            <label>Due date<input name="due" type="date" /></label>
            <label>Destination<select name="lane" required>{[...lanes].sort((a, b) =>
              Number(JSON.stringify(b.boards).includes('club')) - Number(JSON.stringify(a.boards).includes('club')),
            ).map(lane => <option key={lane.id} value={lane.id}>{JSON.stringify(lane.boards).includes('club') ? 'Club · ' : ''}{lane.name}</option>)}</select></label>
            <label>Assignees<select name="assignee" multiple>{people.map(person =>
              <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <label><input type="checkbox" name="reviewed" /> I reviewed the title and instructions for wider sharing</label>
            <button disabled={change.busy}>Create linked task</button>
          </form></details>}
      </article>)}
      {actor.board && <form className="form" onSubmit={event => submit(event, fields => data(
        api.from('decisions').insert({ meeting: record.id, body: fields.get('body') }),
      ))}><label>New decision<textarea name="body" required maxLength={5000} /></label><button disabled={change.busy}>Record decision</button></form>}
    </section>}
  </Page>;
}

type Applicant = { id: string; name: string; email: string; major: string; grad_year: number; teams: string[];
  skills: string; stage: string; version: number };
export function Recruitment() {
  const { applicationId } = useParams();
  const { actor } = useWorkspace();
  const change = useMutation();
  const [notice, setNotice] = useState('');
  const result = useResource('recruitment', () => data<Applicant[]>(
    api.from('applications').select('id,name,email,major,grad_year,teams,skills,stage,version').order('created_at', { ascending: false }),
  ));
  if (!result.value) return <Page title="Recruitment"><Status error={result.error} retry={result.retry} /></Page>;
  const row = result.value.find(entry => entry.id === applicationId);
  if (applicationId && !row) return <Unavailable />;
  const stages = ['New','Reviewed','Interview','Accepted','Rejected'];
  if (!row) return <Page title="Recruitment" actions={<Link to="/apply">Public application form</Link>}>
    <div className="project-grid">{stages.map(stage => <section key={stage} className="project-card"><h2>{stage}</h2>
      <ul className="unstyled">{result.value!.filter(item => item.stage === stage).map(item => <li className="row" key={item.id}>
        <Link to={'/club/recruitment/' + item.id}>{item.name}</Link>
      </li>)}</ul>
    </section>)}</div>
  </Page>;
  const next = row.stage === 'New' ? 'Reviewed' : row.stage === 'Reviewed' ? 'Interview' : row.stage === 'Interview' ? 'Accepted' : null;
  function review(stage: string) {
    void change.run(async () => {
      const invitation = await rpc<string | null>('review_application', {
        application_id: row!.id, stage_name: stage, expected: row!.version,
      });
      if (invitation) {
        const result = await api.functions.invoke('identity', { body: { action: 'invite', email: row!.email,
          display_name: row!.name, role: 'Member' } });
        setNotice(result.error || !result.data?.sent ? 'Application accepted. An invitation is pending delivery.' : 'Invitation sent.');
      }
    });
  }
  return <Page title={row.name} intro={row.stage} actions={<Link to="/club/recruitment">Recruitment</Link>}>
    <InlineError>{change.error}</InlineError><p role="status">{notice}</p>
    <dl><dt>Email</dt><dd>{row.email}</dd><dt>Major</dt><dd>{row.major}</dd><dt>Graduation year</dt><dd>{row.grad_year}</dd>
      <dt>Teams</dt><dd>{row.teams.join(', ')}</dd><dt>Skills</dt><dd>{row.skills}</dd></dl>
    {next && <div className="actions">
      <button className="primary" disabled={change.busy || (next === 'Accepted' && !actor.fresh)}
        onClick={() => review(next)}>{next === 'Accepted' ? 'Accept and invite' : 'Move to ' + next}</button>
      <button disabled={change.busy} onClick={() => review('Rejected')}>Reject</button>
    </div>}
  </Page>;
}

type Contact = { id: string; company: string; name: string; email: string };
type MailLog = { id: string; contact: string; direction: string; sent: string; subject: string; summary: string };

export function Companies() {
  const { companyId } = useParams();
  const { actor } = useWorkspace();
  const navigate = useNavigate();
  const change = useMutation();
  const [query, setQuery] = useState('');
  const result = useResource('company:' + companyId, async () => {
    const [companies, contacts, correspondence] = await Promise.all([
      data<Company[]>(api.from('companies').select('*').order('follow_up', { nullsFirst: false }).order('name')),
      data<Contact[]>(api.from('contacts').select('id,company,name,email').order('name')),
      data<MailLog[]>(api.from('correspondence').select('id,contact,direction,sent,subject,summary').order('sent', { ascending: false }).limit(200)),
    ]);
    return { companies, contacts, correspondence };
  });
  if (!result.value) return <Page title="Sponsor pipeline"><Status error={result.error} retry={result.retry} /></Page>;
  const { companies, contacts, correspondence } = result.value;
  const company = companies.find(item => item.id === companyId);
  const creating = companyId === 'new';
  if (companyId && !company && !creating) return <Unavailable />;
  if (!company && !creating) return <Page title="Sponsor pipeline" actions={<>
    <Link className="button" to="/club/sponsors/import">Import CSV</Link><Link className="button primary" to="/club/sponsors/new">New company</Link>
  </>}>
    <div className="filters"><label>Search companies<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label></div>
    <ul className="unstyled">{companies.filter(item => item.name.toLowerCase().includes(query.toLowerCase())).map(item =>
      <li className="row" key={item.id}><Link to={'/club/sponsors/' + item.id}>{item.name}</Link><span>{item.stage}</span>
        {item.follow_up && !['Signed','Declined'].includes(item.stage) && <span className={item.follow_up < localDay() ? 'urgent' : undefined}>{item.follow_up}</span>}
      </li>)}</ul>
  </Page>;
  const associated = contacts.filter(item => item.company === company?.id);
  function submit(event: FormEvent<HTMLFormElement>, action: (fields: FormData) => Promise<unknown>) {
    event.preventDefault();
    const form = event.currentTarget;
    void change.run(() => action(new FormData(form)), () => form.reset());
  }
  return <Page title={company?.name || 'New company'} actions={<><Link to="/club/sponsors">Sponsor pipeline</Link>
      {company && <Link to={'/club/sponsors/' + company.id + '/page'}>Sponsor page</Link>}</>}>
    <InlineError>{change.error}</InlineError>
    <div className="split">
      <form className="panel form" onSubmit={event => {
        event.preventDefault();
        const values = new FormData(event.currentTarget);
        void change.run(async () => rpc<string>('save_company', {
          company_id: company?.id || null, expected: company?.version || null, details: {
            name: values.get('name'), sector: values.get('sector') || null, stage: values.get('stage'), package: values.get('package'),
            offer: values.get('offer') ? cents(values.get('offer')) : null, terms: values.get('terms') || null,
            follow_up: values.get('follow_up') || null, owner: company?.owner || actor.person, notes: values.get('notes'),
          },
        }), id => navigate('/club/sponsors/' + id));
      }}>
        <label>Company<input name="name" required maxLength={180} defaultValue={company?.name} /></label>
        <label>Sector<input name="sector" maxLength={140} defaultValue={company?.sector || ''} /></label>
        <label>Stage<select name="stage" defaultValue={company?.stage}>{companyStages.map(stage => <option key={stage}>{stage}</option>)}</select></label>
        <label>Package<select name="package" defaultValue={company?.package || ''}>
          <option value="">Undecided</option>{['Platinum','Gold','Silver','In-kind','Custom'].map(name => <option key={name}>{name}</option>)}
        </select></label>
        <p>Platinum {mad(4500000)} · Gold {mad(2500000)} · Silver {mad(700000)}</p>
        <label>Offer, MAD<input name="offer" type="number" min={0} step=".01" defaultValue={company?.offer != null ? company.offer / 100 : ''} /></label>
        <label>Terms<textarea name="terms" maxLength={4000} defaultValue={company?.terms || ''} /></label>
        <label>Next follow-up<input name="follow_up" type="date" defaultValue={company?.follow_up || ''} /></label>
        <label>Notes<textarea name="notes" maxLength={12000} defaultValue={company?.notes} /></label>
        <button className="primary" disabled={change.busy}>{company ? 'Save company' : 'Add company'}</button>
      </form>
      {company && <div>
        <section className="panel"><h2>Contacts</h2><ul className="unstyled">{associated.map(item =>
          <li className="row" key={item.id}><span>{item.name}</span><span>{item.email}</span></li>)}</ul>
          <form className="form" onSubmit={event => submit(event, values => data(api.from('contacts').insert({
            company: company.id, name: values.get('name'), email: String(values.get('email') || '').trim().toLowerCase(),
          })))}>
            <label>Name<input name="name" required maxLength={140} /></label><label>Email<input name="email" type="email" required maxLength={254} /></label>
            <button disabled={change.busy}>Add contact</button>
          </form>
        </section>
        <section className="panel"><h2>Correspondence</h2><ul className="unstyled">{correspondence.filter(item =>
          associated.some(contact => contact.id === item.contact)).map(item => <li className="row" key={item.id}>
          <div><strong>{item.subject}</strong><p>{item.direction} · {localFormat.format(new Date(item.sent))}</p><p>{item.summary}</p></div>
        </li>)}</ul>
          {associated.length > 0 && <form className="form" onSubmit={event => submit(event, async values => data(api.from('correspondence').insert({
            contact: values.get('contact'), direction: values.get('direction'), sent: utcValue(values.get('sent')),
            subject: values.get('subject'), summary: values.get('summary'), logged_by: actor.person,
          })))}>
            <label>Contact<select name="contact">{associated.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Direction<select name="direction"><option value="outbound">Outbound</option><option value="inbound">Inbound</option></select></label>
            <label>Sent, Casablanca time<input name="sent" required type="datetime-local" /></label>
            <label>Subject<input name="subject" required maxLength={240} /></label>
            <label>Summary<textarea name="summary" required maxLength={5000} /></label>
            <button disabled={change.busy}>Log correspondence</button>
          </form>}
        </section>
      </div>}
    </div>
  </Page>;
}

type ImportResult = { rows?: { row: number; company: string; error: string | null; match: string | null }[];
  valid?: number; rejected?: number; requires_merge?: boolean; committed?: boolean; already_imported?: boolean };

export function CompanyImport() {
  const change = useMutation();
  const [csv, setCsv] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [columns, setColumns] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<ImportResult>();
  const [merge, setMerge] = useState(false);
  const [fileError, setFileError] = useState('');
  async function upload(file?: File) {
    setCsv(''); setHeaders([]); setPreview(undefined); setColumns({}); setMerge(false); setFileError('');
    if (!file) return;
    if (file.size > 800_000) { setFileError('Choose a CSV file under 800 KB.'); return; }
    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      setHeaders(csvRows(content)[0]);
      setCsv(content);
    } catch (problem) {
      setFileError(problem instanceof Error ? problem.message : 'The CSV could not be read.');
    }
  }
  function send(submit: boolean) {
    void change.run(async () => {
      const response = await api.functions.invoke<ImportResult>('company-import', { body: { csv, columns, submit, merge } });
      if (response.error || !response.data) throw new Error('Check your column mapping and try again.');
      return response.data;
    }, setPreview);
  }
  return <Page title="Import companies" actions={<Link to="/club/sponsors">Sponsor pipeline</Link>}>
    <InlineError>{fileError || change.error}</InlineError>
    <div className="form panel">
      <label>UTF-8 CSV file<input type="file" accept=".csv,text/csv" onChange={event => void upload(event.target.files?.[0])} /></label>
      {headers.length > 0 && <>
        {Object.entries({ company: 'Company name', sector: 'Sector', name: 'Contact name', email: 'Contact email', currency: 'Currency' }).map(([key,label]) =>
          <label key={key}>{label}<select value={columns[key] || ''} onChange={event => {
            setColumns(current => ({ ...current, [key]: event.target.value })); setPreview(undefined);
          }}><option value="">Select a column</option>{headers.map(header => <option key={header}>{header}</option>)}</select></label>)}
        <button disabled={!columns.company || change.busy} onClick={() => send(false)}>Preview rows</button>
      </>}
    </div>
    {preview && <section className="panel">
      <h2>Import review</h2>
      {preview.already_imported ? <p>This file was already imported.</p> : <>
        <p>{preview.valid} valid · {preview.rejected} rejected{preview.committed ? ' · Saved' : ''}</p>
        <ul className="unstyled">{preview.rows?.map(row => <li key={row.row} className="row">
          <span>Row {row.row} · {row.company}</span><span>{row.error || (row.match ? 'Existing company' : 'New company')}</span>
        </li>)}</ul>
        {preview.requires_merge && <label><input type="checkbox" checked={merge} onChange={event => setMerge(event.target.checked)} />
          Merge the listed matches</label>}
        {!preview.committed && <button className="primary" disabled={change.busy || Boolean(preview.rejected) || Boolean(preview.requires_merge && !merge)}
          onClick={() => send(true)}>Commit import</button>}
      </>}
    </section>}
  </Page>;
}
