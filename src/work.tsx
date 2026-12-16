import { useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CopyLink, Empty, InlineError, Markdown, Page, Status, Unavailable } from './components.tsx';
import { api, data, rpc, useInvalidation, useMutation, useResource, useWorkspace } from './data.ts';
import { PrivateImage, uploadImage } from './media.tsx';
import { HelperTask } from './operations.tsx';
import { dayLabel, localDay, priorities, type Priority } from './domain.ts';

type Person = { id: string; name: string };
type ProjectRow = { id: string; name: string; slug: string; status: string; description: string;
  lead: string; cover: string | null; archived_at: string | null; version: number };
type Milestone = { id: string; project: string; title: string; due: string; completed: string | null; position: number; version: number };
type ResourceLink = { id: string; kind: string; title: string; href: string; version: number };
type BoardRow = { id: string; kind: string; project: string | null };
type Lane = { id: string; name: string; semantic: string; limit_count: number | null; position: number; version: number };
type Card = { id: string; board: string; lane: string; title: string; body: string; due: string | null;
  priority: Priority; blocked: boolean; reason: string | null; github: string | null; position: number;
  completed: string | null; creator: string; version: number };
type Assignment = { id: string; task: string; person: string };
type Label = { id: string; name: string; version: number };
type TaskLabel = { task: string; label: string };
type Comment = { id: string; author: string; body: string; created_at: string; version: number };
type Check = { id: string; body: string; task: string; checked: boolean; position: number; version: number };
type TimeEntry = { id: string; person: string; worked: string; minutes: number; version: number };
const statuses = ['Active', 'Completed', 'Upcoming', 'Paused'];

function projectProgress(milestones: Milestone[]) {
  const done = milestones.filter(item => item.completed).length;
  return milestones.length ? <>
    <p>{done} of {milestones.length} milestones complete</p>
    <progress max={milestones.length} value={done} aria-label="Milestone progress" />
  </> : <p>No milestones yet</p>;
}

export function Projects({ create }: { create?: boolean }) {
  const [query, setQuery] = useSearchParams();
  const result = useResource('project directory', async () => {
    const [projects, milestones, people] = await Promise.all([
      data<ProjectRow[]>(api.from('projects').select('*').order('name')),
      data<Milestone[]>(api.from('milestones').select('*')),
      data<Person[]>(api.from('people').select('id,name').eq('status', 'Active').eq('kind', 'internal').order('name')),
    ]);
    return { projects, milestones, people };
  });
  const { actor } = useWorkspace();
  const change = useMutation();
  const navigate = useNavigate();
  const search = query.get('search') || '';
  const status = query.get('status') || '';
  const archive = query.get('archived') === 'true';
  if (!result.value) return <Page title={create ? 'New project' : 'Projects'}><Status error={result.error} retry={result.retry} /></Page>;
  if (create) return <Page title="New project" actions={<Link to="/projects">Back to projects</Link>}>
    <InlineError>{change.error}</InlineError>
    <form className="form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void change.run(() => rpc<string>('create_project', {
        project_name: fields.get('name'), project_slug: fields.get('slug'), project_status: fields.get('status'),
        project_lead: fields.get('lead'), project_description: fields.get('description'),
      }), id => navigate('/projects/' + id));
    }}>
      <label>Project name<input name="name" required maxLength={140} /></label>
      <label>Slug<input name="slug" required maxLength={90} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
      <label>Status<select name="status">{statuses.map(entry => <option key={entry}>{entry}</option>)}</select></label>
      <label>Lead<select name="lead" required><option value="">Select an active member</option>
        {result.value.people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>
      <label>Description<textarea name="description" maxLength={12000} /></label>
      <button className="primary" disabled={change.busy}>Create project</button>
    </form>
  </Page>;

  const matching = result.value.projects.filter(project => (!status || project.status === status)
    && Boolean(project.archived_at) === archive && project.name.toLowerCase().includes(search.toLowerCase()));
  return <Page title="Projects" actions={actor.board && <Link className="button primary" to="/projects/new">New project</Link>}>
    <div className="filters">
      <label>Search<input type="search" value={search} onChange={event =>
        setQuery({ status, search: event.target.value, archived: String(archive) })} /></label>
      <label>Status<select value={status} onChange={event =>
        setQuery({ status: event.target.value, search, archived: String(archive) })}>
        <option value="">All statuses</option>{statuses.map(name => <option key={name}>{name}</option>)}
      </select></label>
      <label><input type="checkbox" checked={archive} onChange={event =>
        setQuery({ status, search, archived: String(event.target.checked) })} /> Archived</label>
      <button onClick={() => setQuery({})}>Clear filters</button>
    </div>
    {matching.length ? <div className="project-grid">{matching.map(project => <article className="project-card" key={project.id}>
      <span className="eyebrow">{project.status}</span>
      <h2><Link to={'/projects/' + project.id} dir="auto">{project.name}</Link></h2>
      {result.value!.people.find(person => person.id === project.lead) && <p>
        Lead · {result.value!.people.find(person => person.id === project.lead)?.name}</p>}
      {projectProgress(result.value!.milestones.filter(item => item.project === project.id))}
    </article>)}</div> : <Empty title="No projects match these filters." />}
  </Page>;
}

export function Project() {
  const { projectId } = useParams();
  const { pathname } = useLocation();
  const { actor } = useWorkspace();
  const base = '/projects/' + projectId;
  const section = pathname.slice(base.length + 1);
  const result = useResource('project:' + projectId, async () => {
    const project = await data<ProjectRow | null>(api.from('projects').select('*').eq('id', projectId!).maybeSingle());
    if (!project) return null;
    const [board, milestones, links, members, candidates] = await Promise.all([
      data<BoardRow | null>(api.from('boards').select('id,kind,project').eq('project', project.id).maybeSingle()),
      data<Milestone[]>(api.from('milestones').select('*').eq('project', project.id).order('position').order('id')),
      data<ResourceLink[]>(api.from('project_links').select('id,kind,title,href,version').eq('project', project.id).order('title')),
      rpc<Person[]>('project_people', { project_id: project.id }),
      actor.member ? data<Person[]>(api.from('people').select('id,name').eq('status', 'Active').eq('kind', 'internal').order('name')) : Promise.resolve([]),
    ]);
    const lanes = board ? await data<Lane[]>(
      api.from('board_columns').select('id,name,semantic,limit_count,position,version').eq('board', board.id).order('position'),
    ) : [];
    return { project, board, milestones, links, members, candidates, lanes };
  });
  const info = result.value;
  useInvalidation(info?.board ? 'axis:board:' + info.board.id : undefined);
  const change = useMutation();
  if (info === null) return <Unavailable />;
  if (!info) return <Page title="Project"><Status error={result.error} retry={result.retry} /></Page>;
  const { project, board, milestones, links, members, candidates, lanes } = info;
  const canEdit = !project.archived_at && (actor.board || project.lead === actor.person);
  const canConfigure = canEdit || actor.board;
  const tabs = Object.entries({ '': 'Overview', milestones: 'Milestones', people: 'People', resources: 'Resources',
    ...(canConfigure ? { settings: 'Settings' } : {}) });
  if (!tabs.some(([slug]) => slug === section)) return <Unavailable />;
  const drop = (name: string, id: string, version: number) => rpc('trash_work', { object_type: name, object_id: id, expected: version });

  return <Page title={project.name} intro={project.status + (project.archived_at ? ' · Archived' : '')}
    actions={<>{board && <Link className="button primary" to={'/boards/' + board.id}>Open board</Link>}<CopyLink /></>}>
    <nav className="tabs" aria-label="Project sections">{tabs.map(([slug, name]) =>
      <NavLink key={slug} end to={base + (slug ? '/' + slug : '')}>{name}</NavLink>)}
      {(actor.board || project.lead === actor.person) && <NavLink to={base + '/journal'}>Journal</NavLink>}</nav>
    <InlineError>{change.error}</InlineError>
    {!section && <div className="split">
      <section className="panel"><h2>Overview</h2>
        {project.cover && <div className="media-preview"><PrivateImage id={project.cover} alt={project.name + ' cover photo'} /></div>}
        <Markdown source={project.description || 'No description yet.'} /></section>
      <section className="panel surface"><h2>Milestones</h2>{projectProgress(milestones)}</section>
    </div>}
    {section === 'milestones' && <>
      {milestones.length ? <ul className="unstyled">{milestones.map(item => <li className="row" key={item.id}>
        <span>{item.title} · {dayLabel(item.due)}</span>
        {canEdit ? <div className="actions"><button disabled={change.busy} onClick={() => void change.run(() =>
          data(api.from('milestones').update({ completed: item.completed ? null : new Date().toISOString() })
            .eq('id', item.id).eq('version', item.version).select('id').single()))}>
          {item.completed ? 'Reopen' : 'Complete'}</button><button disabled={change.busy} onClick={() =>
          void change.run(() => drop('milestones', item.id, item.version))}>Trash</button></div>
          : <span>{item.completed ? 'Complete' : 'Open'}</span>}
      </li>)}</ul> : <Empty title="No milestones yet" />}
      {canEdit && <form className="form panel" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        void change.run(() => data(api.from('milestones').insert({
          project: project.id, title: fields.get('title'), due: fields.get('due'),
          position: (milestones.at(-1)?.position || 0) + 1024,
        })), () => form.reset());
      }}>
        <h2>Add milestone</h2><label>Title<input name="title" required maxLength={180} /></label>
        <label>Due date<input type="date" name="due" required /></label>
        <button disabled={change.busy}>Add milestone</button>
      </form>}
    </>}
    {section === 'resources' && <>
      {links.length ? <ul className="unstyled">{links.map(link => <li className="row" key={link.id}>
        <a href={link.href} rel="noreferrer">{link.title}</a><span>{link.kind}</span>
        {canEdit && <button disabled={change.busy} onClick={() =>
          void change.run(() => drop('project_links', link.id, link.version))}>Trash</button>}
      </li>)}</ul> : <Empty title="No resources yet." />}
      {canEdit && <form className="form panel" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        void change.run(() => data(api.from('project_links').insert({
          project: project.id, title: fields.get('title'), href: fields.get('href'), kind: fields.get('kind'),
        })), () => form.reset());
      }}>
        <h2>Add resource</h2><label>Name<input name="title" required maxLength={140} /></label>
        <label>HTTPS address<input type="url" name="href" required maxLength={2048} /></label>
        <label>Type<select name="kind">{['GitHub','CAD','OneDrive','Drive','other'].map(kind => <option key={kind}>{kind}</option>)}</select></label>
        <button disabled={change.busy}>Add resource</button>
      </form>}
    </>}
    {section === 'people' && <>
      <ul className="unstyled">{members.map(person => <li className="row" key={person.id}>
        {actor.member ? <Link to={'/members/' + person.id}>{person.name}</Link> : <span>{person.name}</span>}
        {person.id === project.lead ? <span>Lead</span> : canEdit && <button disabled={change.busy}
          onClick={() => void change.run(() => rpc('set_project_member', {
            project_id: project.id, member_id: person.id, active: false,
          }))}>Remove</button>}
      </li>)}</ul>
      {canEdit && <form className="form panel" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        void change.run(() => rpc('set_project_member', { project_id: project.id, member_id: fields.get('person'), active: true }),
          () => form.reset());
      }}>
        <label>Member<select name="person" required><option value="">Select a person</option>
          {candidates.filter(person => !members.some(member => member.id === person.id)).map(person =>
            <option key={person.id} value={person.id}>{person.name}</option>)}
        </select></label><button disabled={change.busy}>Add member</button>
      </form>}
    </>}
    {section === 'settings' && <div className="split">
      <div>
        {canEdit && <form className="form panel" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void change.run(() => data(api.from('projects').update({
            name: fields.get('name'), slug: fields.get('slug'), status: fields.get('status'), description: fields.get('description'),
          }).eq('id', project.id).eq('version', project.version).select('id').single()));
        }}>
          <h2>Project details</h2>
          <label>Name<input name="name" defaultValue={project.name} required maxLength={140} /></label>
          <label>Slug<input name="slug" defaultValue={project.slug} required maxLength={90} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
          <label>Status<select name="status" defaultValue={project.status}>{statuses.map(status => <option key={status}>{status}</option>)}</select></label>
          <label>Description<textarea name="description" defaultValue={project.description} maxLength={12000} /></label>
          <button className="primary" disabled={change.busy}>Save details</button>
        </form>}
        {canEdit && <form className="form panel" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          const image = fields.get('image');
          if (image instanceof File) void change.run(() => uploadImage(image,'project',project.id,String(fields.get('description'))),() => form.reset());
        }}>
          <h2>Project cover</h2>
          <label>Photo<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
          <label>Image description<input name="description" required maxLength={500} /></label>
          <button disabled={change.busy}>Update cover</button>
        </form>}
        {actor.board && <form className="form panel" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void change.run(() => rpc('configure_project', {
            project_id: project.id, new_lead: fields.get('lead'), archive: fields.has('archive'), expected: project.version,
          }));
        }}>
          <h2>Leadership and archive</h2>
          <label>Lead<select name="lead" defaultValue={project.lead}>
            {candidates.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select></label>
          <label><input type="checkbox" name="archive" defaultChecked={Boolean(project.archived_at)} /> Archive project</label>
          <button disabled={change.busy}>Save changes</button>
        </form>}
      </div>
      {canEdit && board && <section className="panel">
        <h2>Board columns</h2>
        {[...lanes, null].map(lane => <form key={lane?.id || 'new'} className="form panel" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          void change.run(() => rpc('save_column', {
            board_id: board.id, column_id: lane?.id || null, column_name: fields.get('name'),
            new_position: Number(fields.get('position')), wip_limit: fields.get('cap') ? Number(fields.get('cap')) : null,
            expected: lane?.version || null,
          }), () => { if (!lane) form.reset(); });
        }}>
          <label>{lane ? 'Column name' : 'New column'}<input name="name" defaultValue={lane?.name} required maxLength={70} /></label>
          <div className="form-grid">
            <label>Position<input name="position" type="number" required defaultValue={lane?.position || (lanes.at(-1)?.position || 0) + 1024} /></label>
            <label>WIP limit<input name="cap" type="number" min={1} defaultValue={lane?.limit_count ?? ''} /></label>
          </div>
          <div className="actions">
            <button disabled={change.busy}>{lane ? 'Save column' : 'Add column'}</button>
            {lane && lane.semantic !== 'done' && <button type="button" disabled={change.busy} onClick={() =>
              void change.run(() => drop('board_columns', lane.id, lane.version))}>Trash column</button>}
          </div>
        </form>)}
      </section>}
    </div>}
  </Page>;
}

async function boardData(board: BoardRow, actor: ReturnType<typeof useWorkspace>['actor']) {
  const [project, lanes, cards, labels, assignments, links, members] = await Promise.all([
    board.project ? data<ProjectRow | null>(api.from('projects').select('*').eq('id', board.project).maybeSingle()) : Promise.resolve(null),
    data<Lane[]>(api.from('board_columns').select('*').eq('board', board.id).order('position').order('id')),
    data<Card[]>(api.from('tasks').select('*').eq('board', board.id).order('position').order('id')),
    data<Label[]>(api.from('labels').select('id,name,version').eq('board', board.id).order('name')),
    data<Assignment[]>(api.from('assignments').select('id,task,person,tasks!inner(board)').eq('tasks.board', board.id)),
    data<TaskLabel[]>(api.from('task_labels').select('task,label,tasks!inner(board)').eq('tasks.board', board.id)),
    board.project ? rpc<Person[]>('project_people', { project_id: board.project }) : actor.board ? data<Person[]>(
      api.from('people').select('id,name,roles!inner(role,end)').in('roles.role', board.kind === 'event' ? ['Board','Member'] : ['Board']).is('roles.end', null)
        .eq('status', 'Active').order('name'),
    ) : Promise.resolve([]),
  ]);
  const write = !project?.archived_at && (actor.board || (actor.member && members.some(person => person.id === actor.person)));
  const manage = !project?.archived_at && (actor.board || project?.lead === actor.person);
  return { board, project, lanes, cards, labels, assignments, links, members, write, manage };
}

export function Board({ club, list }: { club?: boolean; list?: boolean }) {
  const { boardId } = useParams();
  const { actor } = useWorkspace();
  const [filters, setFilters] = useSearchParams();
  const [moving, setMoving] = useState<Card>();
  const [announcement, setAnnouncement] = useState('');
  const [drag, setDrag] = useState<string>();
  const navigate = useNavigate();
  const change = useMutation();
  const result = useResource('board:' + (club ? 'club' : boardId), async () => {
    const request = api.from('boards').select('id,kind,project');
    const board = await data<BoardRow | null>((club ? request.eq('kind', 'club') : request.eq('id', boardId!)).maybeSingle());
    return board ? boardData(board, actor) : null;
  });
  const info = result.value;
  useInvalidation(info ? 'axis:board:' + info.board.id : undefined);
  useEffect(() => { if (actor.member) void rpc('record_work_view').catch(() => {}); }, [actor.member, boardId]);
  if (info === null) return <Unavailable />;
  if (!info) return <Page title={club ? 'Club' : 'Board'}><Status error={result.error} retry={result.retry} /></Page>;
  const { board, project, lanes, cards, labels, assignments, links, members, write, manage } = info;
  const visible = cards.filter(card => {
    const person = filters.get('assignee');
    const label = filters.get('label');
    const due = filters.get('due');
    const priority = filters.get('priority');
    return (!priority || card.priority === priority)
      && (!person || (person === 'unassigned' ? !assignments.some(item => item.task === card.id)
        : assignments.some(item => item.task === card.id && item.person === person)))
      && (!label || links.some(row => row.task === card.id && row.label === label))
      && (!due || (due === 'undated' ? !card.due : Boolean(card.due && card.due < localDay() && !card.completed)));
  });
  const base = '/boards/' + board.id;
  const taskList = list ? visible : [];
  function move(card: Card, lane: string, before: string | null) {
    void change.run(() => rpc('move_task', {
      task_id: card.id, column_id: lane, before_id: before, expected: card.version,
    }), () => {
      setMoving(undefined);
      setAnnouncement('Moved ' + card.title + ' to ' + lanes.find(item => item.id === lane)?.name + '.');
      requestAnimationFrame(() => document.getElementById('move-' + card.id)?.focus());
    });
  }
  function filter(name: string, value: string) {
    const next = new URLSearchParams(filters);
    if (value) next.set(name, value);
    else next.delete(name);
    setFilters(next);
  }
  function renderCard(card: Card) {
    const assignees = assignments.filter(item => item.task === card.id).map(item =>
      members.find(member => member.id === item.person)?.name || 'Assigned member');
    return <li key={card.id} className="card" draggable={write} onDragStart={event => {
      event.dataTransfer.setData('text/plain', card.id);
      event.dataTransfer.effectAllowed = 'move';
      setDrag(card.id);
    }} onDragEnd={() => setDrag(undefined)} onDragOver={event => { if (write && drag) event.preventDefault(); }}
    onDrop={event => {
      if (!write || !drag) return;
      event.preventDefault();
      event.stopPropagation();
      const source = cards.find(entry => entry.id === drag);
      if (source && source.id !== card.id) move(source, card.lane, card.id);
      setDrag(undefined);
    }}>
      <Link to={'/tasks/' + card.id} dir="auto">{card.title}</Link>
      <span className={card.priority === 'Urgent' ? 'urgent' : undefined}>{card.priority}</span>
      {card.due && <span> · {dayLabel(card.due)}</span>}
      {card.blocked && <p>Blocked</p>}
      <p>{assignees.length ? assignees.join(', ') : 'Unassigned'}</p>
      {write && <button id={'move-' + card.id} aria-expanded={moving?.id === card.id}
        onClick={() => setMoving(card)}>Move<span className="visually-hidden"> {card.title}</span></button>}
    </li>;
  }
  return <Page title={club ? 'Club' : project?.name || 'Board'} actions={<>
    {project && <Link to={'/projects/' + project.id}>Project overview</Link>}<CopyLink />
  </>}>
    {club && <nav className="tabs" aria-label="Club sections">
      <NavLink to="/club" end>Operations board</NavLink><NavLink to="/club/admin/people">Administration</NavLink>
      <NavLink to="/club/events">Events</NavLink><NavLink to="/club/meetings">Meetings</NavLink>
      <NavLink to="/club/recruitment">Recruitment</NavLink><NavLink to="/club/sponsors">Sponsors</NavLink>
      <NavLink to="/club/inventory">Inventory</NavLink><NavLink to="/club/finance">Finance</NavLink>
      <NavLink to="/club/publications">Publications</NavLink><NavLink to="/club/reports">Reports</NavLink>
      <NavLink to="/club/admin/health">Health</NavLink>
    </nav>}
    <nav className="tabs" aria-label="Board layout">
      <NavLink end to={(club ? '/club' : base) + (filters.size ? '?' + filters : '')}>Board</NavLink>
      <NavLink to={base + '/list' + (filters.size ? '?' + filters : '')}>List</NavLink>
    </nav>
    <div className="filters">
      <label>Assignee<select value={filters.get('assignee') || ''} onChange={event => filter('assignee', event.target.value)}>
        <option value="">Everyone</option><option value="unassigned">Unassigned</option>
        {members.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </select></label>
      <label>Label<select value={filters.get('label') || ''} onChange={event => filter('label', event.target.value)}>
        <option value="">All labels</option>{labels.map(label => <option key={label.id} value={label.id}>{label.name}</option>)}
      </select></label>
      <label>Priority<select value={filters.get('priority') || ''} onChange={event => filter('priority', event.target.value)}>
        <option value="">All priorities</option>{priorities.map(priority => <option key={priority}>{priority}</option>)}
      </select></label>
      <label>Due<select value={filters.get('due') || ''} onChange={event => filter('due', event.target.value)}>
        <option value="">All dates</option><option value="overdue">Overdue</option><option value="undated">No date</option>
      </select></label>
      <button onClick={() => setFilters({})}>Clear filters</button>
    </div>
    <InlineError>{change.error || result.error}</InlineError>
    <div className="visually-hidden" role="status">{announcement}</div>
    {moving && <MoveCard key={moving.id} card={moving} lanes={lanes} cards={cards} busy={change.busy}
      move={(lane, before) => move(moving, lane, before)}
      close={() => {
        const id = moving.id;
        setMoving(undefined);
        requestAnimationFrame(() => document.getElementById('move-' + id)?.focus());
      }} />}
    {list ? taskList.length ? <ul className="unstyled">{taskList.map(renderCard)}</ul>
      : <Empty title="No cards match these filters." />
      : <div className="board" role="region" aria-label="Kanban columns" tabIndex={0}>
        {lanes.map(lane => <section className="lane" key={lane.id} aria-label={lane.name}
          onDragOver={event => { if (write && drag) event.preventDefault(); }}
          onDrop={event => {
            if (!write || !drag) return;
            event.preventDefault();
            const source = cards.find(entry => entry.id === drag);
            if (source) move(source, lane.id, null);
            setDrag(undefined);
          }}>
          <div className="lane-head"><h2>{lane.name}</h2>
            <span aria-label={lane.limit_count ? 'Cards and WIP limit' : 'Cards'}>
              {cards.filter(card => card.lane === lane.id).length}{lane.limit_count ? ' / ' + lane.limit_count : ''}
            </span></div>
          <ul className="unstyled">{visible.filter(card => card.lane === lane.id).map(renderCard)}</ul>
        </section>)}
      </div>}
    {write && <details className="panel"><summary>Add card</summary><CardForm lanes={lanes} busy={change.busy}
      save={fields => void change.run(() => saveCard(board.id, null, fields), id => navigate('/tasks/' + id))} /></details>}
    {manage && <form className="panel form" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const name = new FormData(form).get('name');
      void change.run(() => data(api.from('labels').insert({ board: board.id, name })), () => form.reset());
    }}>
      <label>New custom label<input name="name" required maxLength={60} /></label><button disabled={change.busy}>Add label</button>
    </form>}
  </Page>;
}

function MoveCard({ card, lanes, cards, busy, move, close }: {
  card: Card; lanes: Lane[]; cards: Card[]; busy: boolean; move: (lane: string, before: string | null) => void; close: () => void;
}) {
  const [lane, setLane] = useState(card.lane);
  return <form className="form panel" onKeyDown={event => {
    if (event.key === 'Escape') close();
  }} onSubmit={event => {
    event.preventDefault();
    const before = String(new FormData(event.currentTarget).get('before') || '');
    move(lane, before || null);
  }}>
    <h2>Move card</h2><p>{card.title}</p>
    <label>Column<select autoFocus value={lane} onChange={event => setLane(event.target.value)}>
      {lanes.map(column => <option key={column.id} value={column.id}>{column.name}</option>)}
    </select></label>
    <label>Position<select name="before" key={lane}>
      <option value="">End of column</option>
      {cards.filter(other => other.lane === lane && other.id !== card.id).map(other =>
        <option key={other.id} value={other.id}>Before {other.title}</option>)}
    </select></label>
    <div className="actions"><button className="primary" disabled={busy}>Move card</button><button type="button" onClick={close}>Cancel</button></div>
  </form>;
}

function saveCard(boardId: string, card: Card | null, fields: FormData) {
  return rpc<string>('save_task', {
    board_id: boardId, task_id: card?.id ?? null, column_id: fields.get('lane') || card?.lane || null,
    title_text: fields.get('title'), body_text: fields.get('body'), due_on: fields.get('due') || null,
    priority_value: fields.get('priority'), is_blocked: fields.has('blocked'),
    block_reason: fields.get('reason') || null, github_url: fields.get('github') || null, expected: card?.version || null,
  });
}

function CardForm({ card, lanes, save, busy }: {
  card?: Card; lanes: Lane[]; save: (fields: FormData) => void; busy: boolean;
}) {
  const [blocked, setBlocked] = useState(card?.blocked || false);
  return <form className="form" onSubmit={event => { event.preventDefault(); save(new FormData(event.currentTarget)); }}>
    <label>Title<input name="title" required maxLength={200} defaultValue={card?.title || ''} /></label>
    <label>Description<textarea name="body" maxLength={24000} defaultValue={card?.body || ''} /></label>
    <div className="form-grid">
      {!card && <label>Column<select name="lane" required>{lanes.map(lane =>
        <option key={lane.id} value={lane.id}>{lane.name}</option>)}</select></label>}
      <label>Due date<input name="due" type="date" defaultValue={card?.due || ''} /></label>
      <label>Priority<select name="priority" defaultValue={card?.priority || 'Medium'}>{priorities.map(priority =>
        <option key={priority}>{priority}</option>)}</select></label>
    </div>
    <label>GitHub issue or pull request<input name="github" type="url" defaultValue={card?.github || ''} /></label>
    <label><input name="blocked" type="checkbox" checked={blocked} onChange={event => setBlocked(event.target.checked)} /> Blocked</label>
    {blocked && <label>Reason<input name="reason" required maxLength={1000} defaultValue={card?.reason || ''} /></label>}
    <button className="primary" disabled={busy}>{card ? 'Save card' : 'Create card'}</button>
  </form>;
}

export function Task() {
  const { taskId } = useParams();
  const { actor } = useWorkspace();
  const navigate = useNavigate();
  const change = useMutation();
  const result = useResource('task:' + taskId, async () => {
    const card = await data<Card | null>(api.from('tasks').select('*').eq('id', taskId!).maybeSingle());
    if (!card) return null;
    const board = await data<BoardRow>(api.from('boards').select('id,kind,project').eq('id', card.board).single());
    const [parent, checks, comments, links, entries] = await Promise.all([
      boardData(board, actor),
      data<Check[]>(api.from('checks').select('*').eq('task', card.id).order('position').order('id')),
      data<Comment[]>(api.from('comments').select('id,author,body,created_at,version').eq('task', card.id).order('created_at')),
      data<(Omit<ResourceLink, 'kind'> & { author: string })[]>(api.from('task_links').select('id,author,title,href,version').eq('task', card.id).order('title')),
      data<TimeEntry[]>(api.from('time_entries').select('id,person,worked,minutes,version').eq('task', card.id).order('worked')),
    ]);
    return { card, parent, checks, comments, links, entries };
  });
  const info = result.value;
  useInvalidation(info ? 'axis:board:' + info.card.board : undefined);
  if (info === null) return taskId && !actor.board ? <HelperTask taskId={taskId} /> : <Unavailable />;
  if (!info) return <Page title="Task"><Status error={result.error} retry={result.retry} /></Page>;
  const { card, parent, checks, comments, links, entries } = info;
  const { lanes, members, write, manage } = parent;
  const assigned = parent.assignments.filter(item => item.task === card.id);
  const ownLabels = parent.links.filter(item => item.task === card.id);
  const complete = lanes.find(lane => lane.semantic === 'done');
  const reopened = lanes.find(lane => lane.semantic === 'todo') || lanes.find(lane => lane.semantic !== 'done');
  const target = card.completed ? reopened : complete;
  function trash(type: string, id: string, version: number, after?: () => void) {
    void change.run(() => rpc('trash_work', { object_type: type, object_id: id, expected: version }), after);
  }
  function submitFields(event: FormEvent<HTMLFormElement>, submit: (form: FormData) => Promise<unknown>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void change.run(() => submit(fields), () => form.reset());
  }
  const titleInfo = [lanes.find(lane => lane.id === card.lane)?.name, card.priority, card.due ? dayLabel(card.due) : 'No date'].filter(Boolean).join(' · ');
  return <Page title={card.title} intro={titleInfo} actions={<>
    <Link to={'/boards/' + card.board}>Open board</Link>
    {write && target && <button className="primary" disabled={change.busy} onClick={() =>
      void change.run(() => rpc('move_task', { task_id: card.id, column_id: target.id, before_id: null, expected: card.version }))}>
      {card.completed ? 'Reopen' : 'Complete'}
    </button>}<CopyLink />
  </>}>
    <InlineError>{change.error || result.error}</InlineError>
    <div className="split">
      <div>
        <section className="panel"><h2>Description</h2>
          {card.blocked && <p className="notice">Blocked · {card.reason}</p>}
          <Markdown source={card.body || 'No description yet.'} />
          {card.github && <a href={card.github} rel="noreferrer">Open on GitHub</a>}
        </section>
        {write && <details className="panel"><summary>Edit card</summary><CardForm card={card} lanes={lanes}
          busy={change.busy} save={fields => void change.run(() => saveCard(card.board, card, fields))} />
          {manage && <button disabled={change.busy} onClick={() =>
            trash('tasks', card.id, card.version, () => navigate('/boards/' + card.board))}>Move card to trash</button>}
        </details>}
        <section className="panel"><h2>Checklist</h2>
          {checks.length ? <ul className="unstyled">{checks.map(check => <li key={check.id} className="row">
            <label><input type="checkbox" disabled={!write || change.busy} checked={check.checked} onChange={event =>
              void change.run(() => rpc('toggle_check', { task_id: card.id, check_id: check.id,
                done: event.target.checked, expected: check.version }))} /> {check.body}</label>
            {write && <button disabled={change.busy} onClick={() => trash('checks', check.id, check.version)}>Trash</button>}
          </li>)}</ul> : <p>No checklist items.</p>}
          {write && <form className="form" onSubmit={event => submitFields(event, fields => data(
            api.from('checks').insert({ task: card.id, body: fields.get('check'), position: (checks.at(-1)?.position || 0) + 1024 }),
          ))}>
            <label>New checklist item<input name="check" required maxLength={300} /></label>
            <button disabled={change.busy}>Add item</button>
          </form>}
        </section>
        <section className="panel"><h2>Comments</h2>
          {!comments.length && <p>No comments yet.</p>}
          <ul className="unstyled">{comments.map(comment => <li key={comment.id} className="row">
            <div><strong>{members.find(person => person.id === comment.author)?.name || 'Club member'}</strong>
              <Markdown source={comment.body} /></div>
            {write && (manage || actor.person === comment.author) && <button disabled={change.busy}
              onClick={() => trash('comments', comment.id, comment.version)}>Trash</button>}
          </li>)}</ul>
          {write && <form className="form" onSubmit={event => submitFields(event, fields => rpc('save_comment', {
            task_id: card.id, comment_id: null, message: fields.get('comment'), mentioned_ids: fields.getAll('mention'),
          }))}>
            <label>Comment<textarea name="comment" required maxLength={8000} /></label>
            <label>Mention participants<select name="mention" multiple>{members.map(member =>
              <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
            <button disabled={change.busy}>Post comment</button>
          </form>}
        </section>
      </div>
      <div>
        <section className="panel"><h2>Assignees</h2>
          <ul className="unstyled">{assigned.map(assignment => <li className="row" key={assignment.id}>
            <span>{members.find(person => person.id === assignment.person)?.name || 'Assigned member'}</span>
            {write && <button disabled={change.busy} onClick={() => void change.run(() => rpc('set_assignment', {
              task_id: card.id, member_id: assignment.person, active: false,
            }))}>Remove</button>}
          </li>)}</ul>
          {!assigned.length && <p>Unassigned</p>}
          {write && <form className="form" onSubmit={event => submitFields(event, fields => rpc('set_assignment', {
            task_id: card.id, member_id: fields.get('person'), active: true,
          }))}>
            <label>Assign member<select name="person" required><option value="">Select a member</option>
              {members.filter(member => !assigned.some(item => item.person === member.id)).map(person =>
                <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
            <button disabled={change.busy}>Assign</button>
          </form>}
        </section>
        <section className="panel"><h2>Labels</h2>
          {parent.labels.filter(label => write || ownLabels.some(item => item.label === label.id)).map(label => <div key={label.id} className="row">
            {write ? <label><input type="checkbox" disabled={change.busy} checked={ownLabels.some(item => item.label === label.id)}
              onChange={event => void change.run(() => rpc('set_task_label', { task_id: card.id, label_id: label.id, active: event.target.checked }))} />
              {label.name}</label> : <span>{label.name}</span>}
          </div>)}
          {!write && !ownLabels.length && <p>No labels.</p>}
        </section>
        <section className="panel"><h2>Links</h2>
          <ul className="unstyled">{links.map(link => <li key={link.id} className="row">
            <a href={link.href} rel="noreferrer">{link.title}</a>
            {write && (manage || actor.person === link.author) && <button disabled={change.busy}
              onClick={() => trash('task_links', link.id, link.version)}>Trash</button>}
          </li>)}</ul>
          {write && <form className="form" onSubmit={event => submitFields(event, fields => rpc('save_task_link', {
            task_id: card.id, link_id: null, link_title: fields.get('title'), link_url: fields.get('url'),
          }))}>
            <label>Link name<input name="title" required maxLength={140} /></label>
            <label>HTTPS address<input type="url" name="url" required maxLength={2048} /></label>
            <button disabled={change.busy}>Add link</button>
          </form>}
        </section>
        {(write || entries.length > 0) && <section className="panel"><h2>Time</h2>
          <ul className="unstyled">{entries.map(entry => <li key={entry.id} className="row">
            <span>{dayLabel(entry.worked)} · {entry.minutes} min</span>
            {write && (actor.board || actor.person === entry.person) && <button disabled={change.busy}
              onClick={() => trash('time_entries', entry.id, entry.version)}>Trash</button>}
          </li>)}</ul>
          {write && <form className="form" onSubmit={event => submitFields(event, fields => rpc('save_time_entry', {
            task_id: card.id, entry_id: null, work_date: fields.get('date'), work_minutes: Number(fields.get('minutes')),
          }))}>
            <label>Date<input type="date" name="date" defaultValue={localDay()} required /></label>
            <label>Minutes<input type="number" name="minutes" min={1} max={1440} required /></label>
            <button disabled={change.busy}>Log time</button>
          </form>}
        </section>}
      </div>
    </div>
  </Page>;
}
