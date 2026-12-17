import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CopyLink, Empty, InlineError, Markdown, Page, Status, Unavailable } from './components.tsx';
import { api, data, rpc, useInvalidation, useMutation, useResource, useWorkspace } from './data.ts';
import { PrivateImage, uploadImage } from './media.tsx';
import { HelperTask } from './operations.tsx';
import { dayLabel, localDay, priorities, type Priority } from './domain.ts';
import { Alert, Badge, Button, ButtonLink, Checkbox, Dialog, Disclosure, FileInput, FormField, Input, NavigationLink, Progress, Select, Subnav, Textarea, Card as UICard } from './components/ui/index.tsx';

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
    <Progress max={milestones.length} value={done} aria-label="Milestone progress" />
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
      <FormField label="Project name"><Input name="name" required maxLength={140} /></FormField>
      <FormField label="Slug"><Input name="slug" required maxLength={90} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></FormField>
      <FormField label="Status"><Select name="status">{statuses.map(entry => <option key={entry}>{entry}</option>)}</Select></FormField>
      <FormField label="Lead"><Select name="lead" required><option value="">Select an active member</option>
        {result.value.people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </Select></FormField>
      <FormField label="Description"><Textarea name="description" maxLength={12000} /></FormField>
      <Button variant="primary" loading={change.busy}>Create project</Button>
    </form>
  </Page>;

  const matching = result.value.projects.filter(project => (!status || project.status === status)
    && Boolean(project.archived_at) === archive && project.name.toLowerCase().includes(search.toLowerCase()));
  return <Page title="Projects" actions={actor.board && <ButtonLink variant="primary" to="/projects/new">New project</ButtonLink>}>
    <div className="filters">
      <FormField label="Search"><Input type="search" value={search} onChange={event =>
        setQuery({ status, search: event.target.value, archived: String(archive) })} /></FormField>
      <FormField label="Status"><Select value={status} onChange={event =>
        setQuery({ status: event.target.value, search, archived: String(archive) })}>
        <option value="">All statuses</option>{statuses.map(name => <option key={name}>{name}</option>)}
      </Select></FormField>
      <FormField checkbox label="Archived"><Checkbox checked={archive} onChange={event =>
        setQuery({ status, search, archived: String(event.target.checked) })} /></FormField>
      <Button onClick={() => setQuery({})}>Clear filters</Button>
    </div>
    {matching.length ? <div className="project-grid">{matching.map(project => <UICard as="article" styleType="tile" className="project-card" key={project.id}>
      <Badge>{project.status}</Badge>
      <h2><Link to={'/projects/' + project.id} dir="auto">{project.name}</Link></h2>
      {result.value!.people.find(person => person.id === project.lead) && <p>
        Lead · {result.value!.people.find(person => person.id === project.lead)?.name}</p>}
      {projectProgress(result.value!.milestones.filter(item => item.project === project.id))}
    </UICard>)}</div> : <Empty title="No projects match these filters." />}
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
    actions={<>{board && <ButtonLink variant="primary" to={'/boards/' + board.id}>Open board</ButtonLink>}<CopyLink /></>}>
    <Subnav aria-label="Project sections">{tabs.map(([slug, name]) =>
      <NavigationLink key={slug} end to={base + (slug ? '/' + slug : '')}>{name}</NavigationLink>)}
      {(actor.board || project.lead === actor.person) && <NavigationLink to={base + '/journal'}>Journal</NavigationLink>}</Subnav>
    <InlineError>{change.error}</InlineError>
    {!section && <div className="split">
      <UICard as="section"><h2>Overview</h2>
        {project.cover && <div className="media-preview"><PrivateImage id={project.cover} alt={project.name + ' cover photo'} /></div>}
        <Markdown source={project.description || 'No description yet.'} /></UICard>
      <UICard as="section" className="surface"><h2>Milestones</h2>{projectProgress(milestones)}</UICard>
    </div>}
    {section === 'milestones' && <>
      {milestones.length ? <ul className="unstyled">{milestones.map(item => <li className="row" key={item.id}>
        <span>{item.title} · {dayLabel(item.due)}</span>
        {canEdit ? <div className="actions"><Button disabled={change.busy} onClick={() => void change.run(() =>
          data(api.from('milestones').update({ completed: item.completed ? null : new Date().toISOString() })
            .eq('id', item.id).eq('version', item.version).select('id').single()))}>
          {item.completed ? 'Reopen' : 'Complete'}</Button><Button disabled={change.busy} onClick={() =>
          void change.run(() => drop('milestones', item.id, item.version))}>Trash</Button></div>
          : <span>{item.completed ? 'Complete' : 'Open'}</span>}
      </li>)}</ul> : <Empty title="No milestones yet" />}
      {canEdit && <UICard as="form" className="form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        void change.run(() => data(api.from('milestones').insert({
          project: project.id, title: fields.get('title'), due: fields.get('due'),
          position: (milestones.at(-1)?.position || 0) + 1024,
        })), () => form.reset());
      }}>
        <h2>Add milestone</h2><FormField label="Title"><Input name="title" required maxLength={180} /></FormField>
        <FormField label="Due date"><Input type="date" name="due" required /></FormField>
        <Button disabled={change.busy}>Add milestone</Button>
      </UICard>}
    </>}
    {section === 'resources' && <>
      {links.length ? <ul className="unstyled">{links.map(link => <li className="row" key={link.id}>
        <a href={link.href} rel="noreferrer">{link.title}</a><span>{link.kind}</span>
        {canEdit && <Button disabled={change.busy} onClick={() =>
          void change.run(() => drop('project_links', link.id, link.version))}>Trash</Button>}
      </li>)}</ul> : <Empty title="No resources yet." />}
      {canEdit && <UICard as="form" className="form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        void change.run(() => data(api.from('project_links').insert({
          project: project.id, title: fields.get('title'), href: fields.get('href'), kind: fields.get('kind'),
        })), () => form.reset());
      }}>
        <h2>Add resource</h2><FormField label="Name"><Input name="title" required maxLength={140} /></FormField>
        <FormField label="HTTPS address"><Input type="url" name="href" required maxLength={2048} /></FormField>
        <FormField label="Type"><Select name="kind">{['GitHub','CAD','OneDrive','Drive','other'].map(kind => <option key={kind}>{kind}</option>)}</Select></FormField>
        <Button disabled={change.busy}>Add resource</Button>
      </UICard>}
    </>}
    {section === 'people' && <>
      <ul className="unstyled">{members.map(person => <li className="row" key={person.id}>
        {actor.member ? <Link to={'/members/' + person.id}>{person.name}</Link> : <span>{person.name}</span>}
        {person.id === project.lead ? <span>Lead</span> : canEdit && <Button disabled={change.busy}
          onClick={() => void change.run(() => rpc('set_project_member', {
            project_id: project.id, member_id: person.id, active: false,
          }))}>Remove</Button>}
      </li>)}</ul>
      {canEdit && <UICard as="form" className="form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        void change.run(() => rpc('set_project_member', { project_id: project.id, member_id: fields.get('person'), active: true }),
          () => form.reset());
      }}>
        <FormField label="Member"><Select name="person" required><option value="">Select a person</option>
          {candidates.filter(person => !members.some(member => member.id === person.id)).map(person =>
            <option key={person.id} value={person.id}>{person.name}</option>)}
        </Select></FormField><Button disabled={change.busy}>Add member</Button>
      </UICard>}
    </>}
    {section === 'settings' && <div className="split">
      <div>
        {canEdit && <UICard as="form" className="form" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void change.run(() => data(api.from('projects').update({
            name: fields.get('name'), slug: fields.get('slug'), status: fields.get('status'), description: fields.get('description'),
          }).eq('id', project.id).eq('version', project.version).select('id').single()));
        }}>
          <h2>Project details</h2>
          <FormField label="Name"><Input name="name" defaultValue={project.name} required maxLength={140} /></FormField>
          <FormField label="Slug"><Input name="slug" defaultValue={project.slug} required maxLength={90} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></FormField>
          <FormField label="Status"><Select name="status" defaultValue={project.status}>{statuses.map(status => <option key={status}>{status}</option>)}</Select></FormField>
          <FormField label="Description"><Textarea name="description" defaultValue={project.description} maxLength={12000} /></FormField>
          <Button variant="primary" loading={change.busy}>Save details</Button>
        </UICard>}
        {canEdit && <UICard as="form" className="form" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          const image = fields.get('image');
          if (image instanceof File) void change.run(() => uploadImage(image,'project',project.id,String(fields.get('description'))),() => form.reset());
        }}>
          <h2>Project cover</h2>
          <FormField label="Photo"><FileInput name="image" accept="image/jpeg,image/png,image/webp" required /></FormField>
          <FormField label="Image description"><Input name="description" required maxLength={500} /></FormField>
          <Button disabled={change.busy}>Update cover</Button>
        </UICard>}
        {actor.board && <UICard as="form" className="form" onSubmit={event => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void change.run(() => rpc('configure_project', {
            project_id: project.id, new_lead: fields.get('lead'), archive: fields.has('archive'), expected: project.version,
          }));
        }}>
          <h2>Leadership and archive</h2>
          <FormField label="Lead"><Select name="lead" defaultValue={project.lead}>
            {candidates.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </Select></FormField>
          <FormField checkbox label="Archive project"><Checkbox name="archive" defaultChecked={Boolean(project.archived_at)} /></FormField>
          <Button disabled={change.busy}>Save changes</Button>
        </UICard>}
      </div>
      {canEdit && board && <UICard as="section">
        <h2>Board columns</h2>
        {[...lanes, null].map(lane => <UICard key={lane?.id || 'new'} as="form" className="form" onSubmit={event => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          void change.run(() => rpc('save_column', {
            board_id: board.id, column_id: lane?.id || null, column_name: fields.get('name'),
            new_position: Number(fields.get('position')), wip_limit: fields.get('cap') ? Number(fields.get('cap')) : null,
            expected: lane?.version || null,
          }), () => { if (!lane) form.reset(); });
        }}>
          <FormField label={lane ? 'Column name' : 'New column'}><Input name="name" defaultValue={lane?.name} required maxLength={70} /></FormField>
          <div className="form-grid">
            <FormField label="Position"><Input name="position" type="number" required defaultValue={lane?.position || (lanes.at(-1)?.position || 0) + 1024} /></FormField>
            <FormField label="WIP limit"><Input name="cap" type="number" min={1} defaultValue={lane?.limit_count ?? ''} /></FormField>
          </div>
          <div className="actions">
            <Button disabled={change.busy}>{lane ? 'Save column' : 'Add column'}</Button>
            {lane && lane.semantic !== 'done' && <Button type="button" disabled={change.busy} onClick={() =>
              void change.run(() => drop('board_columns', lane.id, lane.version))}>Trash column</Button>}
          </div>
        </UICard>)}
      </UICard>}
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

function moveTask(card: Card, lane: string, before: string | null) {
  return rpc('move_task', { task_id: card.id, column_id: lane, before_id: before, expected: card.version });
}

export function Board({ club, list }: { club?: boolean; list?: boolean }) {
  const { boardId } = useParams();
  const { actor } = useWorkspace();
  const [filters, setFilters] = useSearchParams();
  const [moving, setMoving] = useState<Card>();
  const movedCard = useRef<{ id: string; lane: string }>(null);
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
  useEffect(() => {
    const card = movedCard.current;
    if (moving || !card || !info?.cards.some(item => item.id === card.id && item.lane === card.lane)) return;
    movedCard.current = null;
    (document.getElementById('move-' + card.id) || document.getElementById('main'))?.focus();
  }, [info, moving]);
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
  function announceMove(card: Card, lane: string) {
    setAnnouncement('Moved ' + card.title + ' to ' + lanes.find(item => item.id === lane)?.name + '.');
  }
  function move(card: Card, lane: string, before: string | null) {
    void change.run(() => moveTask(card, lane, before), () => announceMove(card, lane));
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
    return <UICard key={card.id} as="li" styleType="tile" className="card" draggable={write} onDragStart={event => {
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
      <div className="actions">
        <Badge urgent={card.priority === 'Urgent'}>{card.priority}</Badge>
        {card.due && <span>{dayLabel(card.due)}</span>}
      </div>
      {card.blocked && <p>Blocked</p>}
      <p>{assignees.length ? assignees.join(', ') : 'Unassigned'}</p>
      {write && <Button id={'move-' + card.id} type="button" aria-haspopup="dialog"
        onClick={() => setMoving(card)}>Move<span className="visually-hidden"> {card.title}</span></Button>}
    </UICard>;
  }
  return <Page title={club ? 'Club' : project?.name || 'Board'} actions={<>
    {project && <Link to={'/projects/' + project.id}>Project overview</Link>}<CopyLink />
  </>}>
    {club && <Subnav aria-label="Club sections">
      <NavigationLink to="/club" end>Operations board</NavigationLink><NavigationLink to="/club/admin/people">Administration</NavigationLink>
      <NavigationLink to="/club/events">Events</NavigationLink><NavigationLink to="/club/meetings">Meetings</NavigationLink>
      <NavigationLink to="/club/recruitment">Recruitment</NavigationLink><NavigationLink to="/club/sponsors">Sponsors</NavigationLink>
      <NavigationLink to="/club/inventory">Inventory</NavigationLink><NavigationLink to="/club/finance">Finance</NavigationLink>
      <NavigationLink to="/club/publications">Publications</NavigationLink><NavigationLink to="/club/reports">Reports</NavigationLink>
      <NavigationLink to="/club/admin/health">Health</NavigationLink>
    </Subnav>}
    <Subnav aria-label="Board layout">
      <NavigationLink end to={(club ? '/club' : base) + (filters.size ? '?' + filters : '')}>Board</NavigationLink>
      <NavigationLink to={base + '/list' + (filters.size ? '?' + filters : '')}>List</NavigationLink>
    </Subnav>
    <div className="filters">
      <FormField label="Assignee"><Select value={filters.get('assignee') || ''} onChange={event => filter('assignee', event.target.value)}>
        <option value="">Everyone</option><option value="unassigned">Unassigned</option>
        {members.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
      </Select></FormField>
      <FormField label="Label"><Select value={filters.get('label') || ''} onChange={event => filter('label', event.target.value)}>
        <option value="">All labels</option>{labels.map(label => <option key={label.id} value={label.id}>{label.name}</option>)}
      </Select></FormField>
      <FormField label="Priority"><Select value={filters.get('priority') || ''} onChange={event => filter('priority', event.target.value)}>
        <option value="">All priorities</option>{priorities.map(priority => <option key={priority}>{priority}</option>)}
      </Select></FormField>
      <FormField label="Due"><Select value={filters.get('due') || ''} onChange={event => filter('due', event.target.value)}>
        <option value="">All dates</option><option value="overdue">Overdue</option><option value="undated">No date</option>
      </Select></FormField>
      <Button onClick={() => setFilters({})}>Clear filters</Button>
    </div>
    <InlineError>{change.error || result.error}</InlineError>
    <div className="visually-hidden" role="status">{announcement}</div>
    {moving && <MoveCard key={moving.id} card={moving} lanes={lanes} cards={cards}
      onMoved={lane => {
        movedCard.current = { id: moving.id, lane };
        announceMove(moving, lane);
        setMoving(undefined);
      }}
      close={() => setMoving(undefined)} />}
    {list ? taskList.length ? <ul className="unstyled">{taskList.map(renderCard)}</ul>
      : <Empty title="No cards match these filters." />
      : <div className="board" role="region" aria-label="Kanban columns" tabIndex={0}>
        {lanes.map(lane => <UICard as="section" styleType="inset" className="lane" key={lane.id} aria-label={lane.name}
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
        </UICard>)}
      </div>}
    {write && <Disclosure title="Add card"><CardForm lanes={lanes} busy={change.busy}
      save={fields => void change.run(() => saveCard(board.id, null, fields), id => navigate('/tasks/' + id))} /></Disclosure>}
    {manage && <UICard as="form" className="form" onSubmit={event => {
      event.preventDefault();
      const form = event.currentTarget;
      const name = new FormData(form).get('name');
      void change.run(() => data(api.from('labels').insert({ board: board.id, name })), () => form.reset());
    }}>
      <FormField label="New custom label"><Input name="name" required maxLength={60} /></FormField><Button disabled={change.busy}>Add label</Button>
    </UICard>}
  </Page>;
}

function MoveCard({ card, lanes, cards, onMoved, close }: {
  card: Card; lanes: Lane[]; cards: Card[]; onMoved: (lane: string) => void; close: () => void;
}) {
  const [lane, setLane] = useState(card.lane);
  const change = useMutation();
  return <Dialog.Root open onOpenChange={open => { if (!open && !change.busy) close(); }}>
    <Dialog.Content onCloseAutoFocus={event => {
      event.preventDefault();
      document.getElementById('move-' + card.id)?.focus();
    }}>
      <Dialog.Title as="h2">Move card</Dialog.Title>
      <Dialog.Description>{card.title}</Dialog.Description>
      <form className="form" onSubmit={event => {
        event.preventDefault();
        const before = String(new FormData(event.currentTarget).get('before') || '');
        void change.run(() => moveTask(card, lane, before || null), () => onMoved(lane));
      }}>
        <FormField label="Column"><Select value={lane} onChange={event => setLane(event.target.value)}>
          {lanes.map(column => <option key={column.id} value={column.id}>{column.name}</option>)}
        </Select></FormField>
        <FormField label="Position"><Select name="before" key={lane}>
          <option value="">End of column</option>
          {cards.filter(other => other.lane === lane && other.id !== card.id).map(other =>
            <option key={other.id} value={other.id}>Before {other.title}</option>)}
        </Select></FormField>
        <InlineError>{change.error}</InlineError>
        <div className="actions">
          <Button variant="primary" loading={change.busy}>Move card</Button>
          <Dialog.Close><Button type="button" disabled={change.busy}>Cancel</Button></Dialog.Close>
        </div>
      </form>
    </Dialog.Content>
  </Dialog.Root>;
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
    <FormField label="Title"><Input name="title" required maxLength={200} defaultValue={card?.title || ''} /></FormField>
    <FormField label="Description"><Textarea name="body" maxLength={24000} defaultValue={card?.body || ''} /></FormField>
    <div className="form-grid">
      {!card && <FormField label="Column"><Select name="lane" required>{lanes.map(lane =>
        <option key={lane.id} value={lane.id}>{lane.name}</option>)}</Select></FormField>}
      <FormField label="Due date"><Input name="due" type="date" defaultValue={card?.due || ''} /></FormField>
      <FormField label="Priority"><Select name="priority" defaultValue={card?.priority || 'Medium'}>{priorities.map(priority =>
        <option key={priority}>{priority}</option>)}</Select></FormField>
    </div>
    <FormField label="GitHub issue or pull request"><Input name="github" type="url" defaultValue={card?.github || ''} /></FormField>
    <FormField checkbox label="Blocked"><Checkbox name="blocked" checked={blocked} onChange={event => setBlocked(event.target.checked)} /></FormField>
    {blocked && <FormField label="Reason"><Input name="reason" required maxLength={1000} defaultValue={card?.reason || ''} /></FormField>}
    <Button variant="primary" loading={busy}>{card ? 'Save card' : 'Create card'}</Button>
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
    {write && target && <Button variant="primary" loading={change.busy} onClick={() =>
      void change.run(() => rpc('move_task', { task_id: card.id, column_id: target.id, before_id: null, expected: card.version }))}>
      {card.completed ? 'Reopen' : 'Complete'}
    </Button>}<CopyLink />
  </>}>
    <InlineError>{change.error || result.error}</InlineError>
    <div className="split">
      <div>
        <UICard as="section"><h2>Description</h2>
          {card.blocked && <Alert>Blocked · {card.reason}</Alert>}
          <Markdown source={card.body || 'No description yet.'} />
          {card.github && <a href={card.github} rel="noreferrer">Open on GitHub</a>}
        </UICard>
        {write && <Disclosure title="Edit card"><CardForm card={card} lanes={lanes}
          busy={change.busy} save={fields => void change.run(() => saveCard(card.board, card, fields))} />
          {manage && <Button disabled={change.busy} onClick={() =>
            trash('tasks', card.id, card.version, () => navigate('/boards/' + card.board))}>Move card to trash</Button>}
        </Disclosure>}
        <UICard as="section"><h2>Checklist</h2>
          {checks.length ? <ul className="unstyled">{checks.map(check => <li key={check.id} className="row">
            <FormField checkbox label={check.body}><Checkbox disabled={!write || change.busy} checked={check.checked} onChange={event =>
              void change.run(() => rpc('toggle_check', { task_id: card.id, check_id: check.id,
                done: event.target.checked, expected: check.version }))} /></FormField>
            {write && <Button disabled={change.busy} onClick={() => trash('checks', check.id, check.version)}>Trash</Button>}
          </li>)}</ul> : <p>No checklist items.</p>}
          {write && <form className="form" onSubmit={event => submitFields(event, fields => data(
            api.from('checks').insert({ task: card.id, body: fields.get('check'), position: (checks.at(-1)?.position || 0) + 1024 }),
          ))}>
            <FormField label="New checklist item"><Input name="check" required maxLength={300} /></FormField>
            <Button disabled={change.busy}>Add item</Button>
          </form>}
        </UICard>
        <UICard as="section"><h2>Comments</h2>
          {!comments.length && <p>No comments yet.</p>}
          <ul className="unstyled">{comments.map(comment => <li key={comment.id} className="row">
            <div><strong>{members.find(person => person.id === comment.author)?.name || 'Club member'}</strong>
              <Markdown source={comment.body} /></div>
            {write && (manage || actor.person === comment.author) && <Button disabled={change.busy}
              onClick={() => trash('comments', comment.id, comment.version)}>Trash</Button>}
          </li>)}</ul>
          {write && <form className="form" onSubmit={event => submitFields(event, fields => rpc('save_comment', {
            task_id: card.id, comment_id: null, message: fields.get('comment'), mentioned_ids: fields.getAll('mention'),
          }))}>
            <FormField label="Comment"><Textarea name="comment" required maxLength={8000} /></FormField>
            <FormField label="Mention participants"><Select name="mention" multiple>{members.map(member =>
              <option key={member.id} value={member.id}>{member.name}</option>)}</Select></FormField>
            <Button disabled={change.busy}>Post comment</Button>
          </form>}
        </UICard>
      </div>
      <div>
        <UICard as="section"><h2>Assignees</h2>
          <ul className="unstyled">{assigned.map(assignment => <li className="row" key={assignment.id}>
            <span>{members.find(person => person.id === assignment.person)?.name || 'Assigned member'}</span>
            {write && <Button disabled={change.busy} onClick={() => void change.run(() => rpc('set_assignment', {
              task_id: card.id, member_id: assignment.person, active: false,
            }))}>Remove</Button>}
          </li>)}</ul>
          {!assigned.length && <p>Unassigned</p>}
          {write && <form className="form" onSubmit={event => submitFields(event, fields => rpc('set_assignment', {
            task_id: card.id, member_id: fields.get('person'), active: true,
          }))}>
            <FormField label="Assign member"><Select name="person" required><option value="">Select a member</option>
              {members.filter(member => !assigned.some(item => item.person === member.id)).map(person =>
                <option key={person.id} value={person.id}>{person.name}</option>)}</Select></FormField>
            <Button disabled={change.busy}>Assign</Button>
          </form>}
        </UICard>
        <UICard as="section"><h2>Labels</h2>
          {parent.labels.filter(label => write || ownLabels.some(item => item.label === label.id)).map(label => <div key={label.id} className="row">
            {write ? <FormField checkbox label={label.name}><Checkbox disabled={change.busy} checked={ownLabels.some(item => item.label === label.id)}
              onChange={event => void change.run(() => rpc('set_task_label', { task_id: card.id, label_id: label.id, active: event.target.checked }))} /></FormField> : <span>{label.name}</span>}
          </div>)}
          {!write && !ownLabels.length && <p>No labels.</p>}
        </UICard>
        <UICard as="section"><h2>Links</h2>
          <ul className="unstyled">{links.map(link => <li key={link.id} className="row">
            <a href={link.href} rel="noreferrer">{link.title}</a>
            {write && (manage || actor.person === link.author) && <Button disabled={change.busy}
              onClick={() => trash('task_links', link.id, link.version)}>Trash</Button>}
          </li>)}</ul>
          {write && <form className="form" onSubmit={event => submitFields(event, fields => rpc('save_task_link', {
            task_id: card.id, link_id: null, link_title: fields.get('title'), link_url: fields.get('url'),
          }))}>
            <FormField label="Link name"><Input name="title" required maxLength={140} /></FormField>
            <FormField label="HTTPS address"><Input type="url" name="url" required maxLength={2048} /></FormField>
            <Button disabled={change.busy}>Add link</Button>
          </form>}
        </UICard>
        {(write || entries.length > 0) && <UICard as="section"><h2>Time</h2>
          <ul className="unstyled">{entries.map(entry => <li key={entry.id} className="row">
            <span>{dayLabel(entry.worked)} · {entry.minutes} min</span>
            {write && (actor.board || actor.person === entry.person) && <Button disabled={change.busy}
              onClick={() => trash('time_entries', entry.id, entry.version)}>Trash</Button>}
          </li>)}</ul>
          {write && <form className="form" onSubmit={event => submitFields(event, fields => rpc('save_time_entry', {
            task_id: card.id, entry_id: null, work_date: fields.get('date'), work_minutes: Number(fields.get('minutes')),
          }))}>
            <FormField label="Date"><Input type="date" name="date" defaultValue={localDay()} required /></FormField>
            <FormField label="Minutes"><Input type="number" name="minutes" min={1} max={1440} required /></FormField>
            <Button disabled={change.busy}>Log time</Button>
          </form>}
        </UICard>}
      </div>
    </div>
  </Page>;
}
