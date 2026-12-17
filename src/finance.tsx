import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CopyLink, Empty, InlineError, Page, Status, Unavailable } from './components.tsx';
import { api, data, rpc, useMutation, useResource, useWorkspace } from './data.ts';
import { dayLabel, localDay } from './domain.ts';
import { cents, mad } from './operations.tsx';
import { PrivateImage, uploadImage } from './media.tsx';
import { SelectOption, Button, ButtonLink, Card, Checkbox, FileInput, FormField, Input, Select, Table, Textarea } from './components/ui/index.tsx';

type InventoryItem = { id: string; name: string; category: string; location: string; photo: string | null;
  borrowable: boolean; available: number; version: number; threshold: number | null };
type Loan = { id: string; item: string; borrower: string; units: number; due: string; returned: string | null };
type Purchase = { id: string; requester: string; item: string; link: string; cost: number; project: string;
  reason: string; state: string; response: string | null; version: number };
type Allocation = { id: string; project: string; source: string; starts: string; ends: string;
  allocated: number; committed: number; spent: number; available: number };
type Expense = { id: string; project: string; source: string; amount: number; spent: string; receipt: string;
  description: string; reverses: string | null };
type Project = { id: string; name: string };
type Source = { id: string; kind: string; label: string };

function fields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

export function Inventory({ club }: { club?: boolean }) {
  const { actor } = useWorkspace();
  const { itemId } = useParams();
  const navigate = useNavigate();
  const change = useMutation();
  const operation = useRef<string>(crypto.randomUUID());
  const itemKey = useRef<string>(crypto.randomUUID());
  const loanKey = useRef<string>(crypto.randomUUID());
  const result = useResource('inventory', async () => {
    const [catalogue, loans, people] = await Promise.all([
      rpc<InventoryItem[]>('inventory_catalogue'),
      data<Loan[]>(api.from('loans').select('id,item,borrower,units,due,returned').order('checked_out', { ascending: false }).limit(150)),
      actor.board ? data<{ id: string; name: string }[]>(api.from('people').select('id,name').eq('kind','internal')) : Promise.resolve([]),
    ]);
    return { catalogue, loans, people };
  });
  const info = result.value;
  if (!info) return <Page title="Inventory"><Status error={result.error} retry={result.retry} /></Page>;
  const entry = info.catalogue.find(item => item.id === itemId);
  const creating = itemId === 'new' && actor.board;
  if (itemId && !entry && !creating) return <Unavailable />;
  const title = entry?.name || (creating ? 'New inventory item' : club ? 'Inventory' : 'My loans');
  const loans = info.loans.filter(item => !item.returned && (!entry || item.item === entry.id));
  return <Page title={title} actions={entry ? <CopyLink /> : club && <ButtonLink to="/club/inventory/new" variant="primary">New item</ButtonLink>}>
    <InlineError>{change.error}</InlineError>
    {entry && <>
      {entry.photo && <Card className="media-preview"><PrivateImage id={entry.photo} alt={entry.name} /></Card>}
      <p>{entry.category} · {entry.location} · {entry.available} available</p>
      {entry.borrowable && entry.available > 0 && <Card as="form" className="form" onSubmit={event => {
        const input = fields(event);
        void change.run(() => rpc('borrow_item', {
          item_id: entry.id, units_count: Number(input.get('units')), due_back: new Date(String(input.get('due'))).toISOString(),
          loan_id: loanKey.current,
        }), () => { loanKey.current = crypto.randomUUID(); navigate('/me/loans'); });
      }}>
        <h2>Borrow equipment</h2>
        <FormField label="Units"><Input name="units" type="number" min={1} max={entry.available} defaultValue={1} required /></FormField>
        <FormField label="Return by, device time"><Input name="due" type="datetime-local" required /></FormField>
        <Button variant="primary" loading={change.busy}>Borrow</Button>
      </Card>}
    </>}
    {actor.board && (entry || creating) && <div className="split">
      <Card as="form" className="form" onSubmit={event => {
        const input = fields(event);
        void change.run(() => rpc<string>('save_inventory_item', {
          item_id: entry?.id || itemKey.current, expected: entry?.version || null, details: {
            name: input.get('name'), category: input.get('category'), location: input.get('location'),
            opening: Number(input.get('opening') || 0), threshold: Number(input.get('threshold')), borrowable: input.has('borrowable'),
          },
        }), id => navigate('/inventory/' + id));
      }}>
        <h2>{entry ? 'Catalogue details' : 'Add to catalogue'}</h2>
        <FormField label="Name"><Input name="name" maxLength={180} defaultValue={entry?.name} required /></FormField>
        <FormField label="Category"><Input name="category" maxLength={90} defaultValue={entry?.category} required /></FormField>
        <FormField label="Location"><Input name="location" maxLength={160} defaultValue={entry?.location} required /></FormField>
        {!entry && <FormField label="Starting quantity"><Input name="opening" type="number" min={0} defaultValue={0} required /></FormField>}
        <FormField label="Low-stock threshold"><Input name="threshold" type="number" min={0} defaultValue={entry?.threshold ?? 0} required /></FormField>
        <FormField checkbox label="Borrowable"><Checkbox name="borrowable" defaultChecked={entry?.borrowable ?? true} /></FormField>
        <Button disabled={change.busy}>Save item</Button>
      </Card>
      {entry && <div>
        <Card as="form" className="form" onSubmit={event => {
          const form = event.currentTarget;
          const input = fields(event);
          void change.run(() => rpc('adjust_stock', {
            item_id: entry.id, quantity: Number(input.get('quantity')), explanation: input.get('reason'), operation_id: operation.current,
          }), () => { operation.current = crypto.randomUUID(); form.reset(); });
        }}>
          <h2>Adjust stock</h2>
          <FormField label="Unit change"><Input name="quantity" type="number" required /></FormField>
          <FormField label="Reason"><Input name="reason" maxLength={1000} required /></FormField>
          <Button disabled={change.busy}>Post adjustment</Button>
          <Button type="button" disabled={change.busy} onClick={() => void change.run(() => rpc('trash_inventory_item', {
            item_id: entry.id, expected: entry.version,
          }), () => navigate('/club/inventory'))}>Move item to trash</Button>
        </Card>
        <Card as="form" className="form" onSubmit={event => {
          const input = fields(event);
          const file = input.get('photo');
          if (file instanceof File) void change.run(() => uploadImage(file,'inventory',entry.id,String(input.get('alt'))));
        }}>
          <h2>Item photo</h2><FormField label="Photo"><FileInput name="photo" accept="image/png,image/jpeg,image/webp" required /></FormField>
          <FormField label="Image description"><Input name="alt" required maxLength={500} /></FormField><Button disabled={change.busy}>Upload photo</Button>
        </Card>
      </div>}
    </div>}
    {!entry && !creating && <Card as="section"><h2>Catalogue</h2>
      {info.catalogue.length ? <ul className="unstyled">{info.catalogue.map(item => <li key={item.id} className="row">
        <Link to={'/inventory/' + item.id}>{item.name}</Link><span>{item.category} · {item.available} available</span>
      </li>)}</ul> : <Empty title="No equipment recorded." />}
    </Card>}
    {!creating && <Card as="section"><h2>Open loans</h2>
      {loans.length ? <ul className="unstyled">{loans.map(loan => <li key={loan.id} className="row">
        <div><Link to={'/inventory/' + loan.item}>{info.catalogue.find(item => item.id === loan.item)?.name || 'Item'}</Link>
          <p>{loan.units} units · Due {dayLabel(loan.due.slice(0,10))}{actor.board ? ' · ' + (info.people.find(person => person.id === loan.borrower)?.name || 'Member') : ''}</p></div>
        <Button disabled={change.busy} onClick={() => void change.run(() => rpc('return_item',{ loan_id: loan.id }))}>Return</Button>
      </li>)}</ul> : <Empty title="Nothing borrowed." />}
    </Card>}
  </Page>;
}

export function Requests({ club }: { club?: boolean }) {
  const { requestId } = useParams();
  const { actor } = useWorkspace();
  const navigate = useNavigate();
  const change = useMutation();
  const operation = useRef<string>(crypto.randomUUID());
  const posting = useRef<string>(crypto.randomUUID());
  const [receipt, setReceipt] = useState('');
  const result = useResource('requests:' + requestId + ':' + Boolean(club), async () => {
    const [requests, projects, memberships, budget, inventory, expenses] = await Promise.all([
      data<Purchase[]>((actor.board && (club || requestId) ? api.from('requests').select('*') :
        api.from('requests').select('*').eq('requester',actor.person)).order('created_at', { ascending: false })),
      data<Project[]>(api.from('projects').select('id,name').order('name')),
      data<{ project: string }[]>(api.from('memberships').select('project').eq('person',actor.person).is('end',null)),
      actor.board ? rpc<Allocation[]>('finance_totals') : Promise.resolve([]),
      actor.board ? rpc<InventoryItem[]>('inventory_catalogue') : Promise.resolve([]),
      actor.board ? data<Expense[]>(api.from('expenses').select('id,project,source,amount,spent,receipt,description,reverses').order('spent')) : Promise.resolve([]),
    ]);
    return { requests, projects, memberships, budget, inventory, expenses };
  });
  const info = result.value;
  if (!info) return <Page title="Purchase requests"><Status error={result.error} retry={result.retry} /></Page>;
  const entry = info.requests.find(row => row.id === requestId);
  const creating = requestId === 'new';
  if (requestId && !entry && !creating) return <Unavailable />;
  if (!entry && !creating) return <Page title={club ? 'Purchase queue' : 'My requests'}
    actions={<ButtonLink variant="primary" to="/requests/new">New purchase request</ButtonLink>}>
    {info.requests.length ? <ul className="unstyled">{info.requests.map(row => <li key={row.id} className="row">
      <Link to={'/requests/' + row.id}>{row.item}</Link><span>{mad(row.cost)} · {row.state}</span>
    </li>)}</ul> : <Empty title="No purchase requests." />}
  </Page>;
  const canEdit = !entry || (entry.requester === actor.person && entry.state === 'pending');
  return <Page title={entry?.item || 'New purchase request'}
    intro={entry ? mad(entry.cost) + ' · ' + entry.state : undefined}
    actions={entry && <CopyLink />}>
    <InlineError>{change.error}</InlineError>
    {entry && <Card as="section"><h2>Request details</h2>
      <p>{entry.reason}</p><p><a href={entry.link} rel="noreferrer">Product link</a></p>
      {entry.response && <p>Decision comment · {entry.response}</p>}
    </Card>}
    {canEdit && <Card as="form" className="form" onSubmit={event => {
      const input = fields(event);
      void change.run(async () => rpc<string>('save_purchase_request', {
        request_id: entry?.id || operation.current, expected: entry?.version || null, details: {
          item: input.get('item'), link: input.get('link'), cost: cents(input.get('cost')),
          project: input.get('project'), reason: input.get('reason'),
        },
      }), id => navigate('/requests/' + id));
    }}>
      <FormField label="Item"><Input name="item" required maxLength={180} defaultValue={entry?.item} /></FormField>
      <FormField label="HTTPS product link"><Input name="link" type="url" required maxLength={2048} defaultValue={entry?.link} /></FormField>
      <FormField label="Estimated cost, MAD"><Input name="cost" type="number" min=".01" step=".01" required defaultValue={entry && entry.cost / 100} /></FormField>
      <FormField label="Project"><Select name="project" defaultValue={entry?.project || ''} required><SelectOption value="">Select joined project</SelectOption>
        {info.projects.filter(project => info.memberships.some(item => item.project === project.id)).map(project =>
          <SelectOption key={project.id} value={project.id}>{project.name}</SelectOption>)}
      </Select></FormField>
      <FormField label="Reason"><Textarea name="reason" required maxLength={5000} defaultValue={entry?.reason} /></FormField>
      <Button variant="primary" loading={change.busy}>{entry ? 'Save request' : 'Submit request'}</Button>
    </Card>}
    {entry && ((canEdit && entry.state === 'pending') || (actor.board && ['pending','approved'].includes(entry.state))) &&
      <Button disabled={change.busy} onClick={() => void change.run(() => rpc('withdraw_purchase_request', {
        request_id: entry.id, expected: entry.version,
      }))}>Withdraw request</Button>}
    {entry && actor.board && entry.state === 'pending' && <Card as="form" className="form" onSubmit={event => {
      const input = fields(event);
      void change.run(() => rpc('decide_purchase_request', {
        request_id: entry.id, approve: input.get('decision') === 'approve',
        allocation_id: input.get('allocation') || null, decision_comment: input.get('comment'),
        override_note: input.get('override') || null, expected: entry.version,
      }));
    }}>
      <h2>Board decision</h2>
      <FormField label="Decision"><Select name="decision"><SelectOption value="approve">Approve</SelectOption><SelectOption value="reject">Reject</SelectOption></Select></FormField>
      <FormField label="Allocation for approval"><Select name="allocation"><SelectOption value="">Select an allocation</SelectOption>
        {info.budget.filter(item => item.project === entry.project).map(item => <SelectOption key={item.id} value={item.id}>
          {item.starts} to {item.ends} · {mad(item.available)} available</SelectOption>)}
      </Select></FormField>
      <FormField label="Decision comment"><Textarea name="comment" required maxLength={5000} /></FormField>
      <FormField label="Override reason if allocation is short"><Input name="override" maxLength={1000} /></FormField>
      <Button disabled={change.busy}>Save decision</Button>
    </Card>}
    {entry && actor.board && entry.state === 'approved' && <div className="split">
      <Card as="form" className="form" onSubmit={event => {
        const input = fields(event);
        const file = input.get('image');
        if (file instanceof File) void change.run(() => uploadImage(file,'receipt',entry.id,String(input.get('alt'))),setReceipt);
      }}>
        <h2>Verify receipt</h2>
        <FormField label="Receipt image"><FileInput name="image" accept="image/jpeg,image/png,image/webp" required /></FormField>
        <FormField label="Description"><Input name="alt" required maxLength={500} /></FormField>
        <Button disabled={change.busy}>Verify image</Button>
        {receipt && <div className="media-preview"><PrivateImage id={receipt} alt="Purchase receipt" /></div>}
      </Card>
      <Card as="form" className="form" onSubmit={event => {
        const input = fields(event);
        void change.run(async () => rpc('post_purchase', {
          request_id: entry.id, receipt_id: receipt, actual: cents(input.get('amount')), spent_on: input.get('date'),
          override_note: input.get('override') || null, operation_id: posting.current,
          stock_item_id: input.get('inventory') || null, stock_units: input.get('units') ? Number(input.get('units')) : null,
        }));
      }}>
        <h2>Post purchase</h2>
        <FormField label="Actual cost, MAD"><Input name="amount" type="number" min=".01" step=".01" required /></FormField>
        <FormField label="Purchase date"><Input name="date" type="date" defaultValue={localDay()} required /></FormField>
        <FormField label="Inventory item, optional"><Select name="inventory"><SelectOption value="">No stock movement</SelectOption>
          {info.inventory.map(item => <SelectOption key={item.id} value={item.id}>{item.name}</SelectOption>)}
        </Select></FormField>
        <FormField label="Units purchased"><Input name="units" type="number" min={1} /></FormField>
        <FormField label="Override reason if allocation is short"><Input name="override" maxLength={1000} /></FormField>
        <Button variant="primary" loading={change.busy} disabled={change.busy || !receipt}>Post verified purchase</Button>
      </Card>
    </div>}
  </Page>;
}

export function Finance() {
  const { financeId } = useParams();
  const change = useMutation();
  const [project, setProject] = useState('');
  const [source, setSource] = useState('');
  const [from, setFrom] = useState('');
  const [through, setThrough] = useState('');
  const result = useResource('finance', async () => {
    const [totals, projects, sources, companies, expenses] = await Promise.all([
      rpc<Allocation[]>('finance_totals'),
      data<Project[]>(api.from('projects').select('id,name').order('name')),
      data<Source[]>(api.from('sources').select('id,kind,label').order('label')),
      data<{ id: string; name: string }[]>(api.from('companies').select('id,name').order('name')),
      data<Expense[]>(api.from('expenses').select('id,project,source,amount,spent,receipt,description,reverses').order('spent', { ascending: false })),
    ]);
    return { totals, projects, sources, companies, expenses };
  });
  if (!result.value) return <Page title="Finance"><Status error={result.error} retry={result.retry} /></Page>;
  const { totals, projects, sources, companies, expenses } = result.value;
  const record = expenses.find(item => item.id === financeId);
  if (financeId && !record) return <Unavailable />;
  if (record) return <Page title={record.description} intro={mad(record.amount)} actions={<Link to="/club/finance">Finance</Link>}>
    <InlineError>{change.error}</InlineError>
    <Card as="section" className="media-preview"><PrivateImage id={record.receipt} alt="Purchase receipt" /></Card>
    {!record.reverses && !expenses.some(item => item.reverses === record.id) && <Card as="form" className="form" onSubmit={event => {
      const input = fields(event);
      void change.run(() => rpc('reverse_expense', { expense_id: record.id, explanation: input.get('reason'), operation_id: crypto.randomUUID() }));
    }}><FormField label="Reason for reversal"><Textarea name="reason" maxLength={5000} required /></FormField>
      <Button disabled={change.busy}>Post reversal</Button></Card>}
  </Page>;
  const filtered = expenses.filter(item => (!project || item.project === project) && (!source || item.source === source)
    && (!from || item.spent >= from) && (!through || item.spent <= through));
  const budgets = totals.filter(item => (!project || item.project === project) && (!source || item.source === source)
    && (!from || item.ends >= from) && (!through || item.starts <= through));
  const hasFilters = Boolean(project || source || from || through);
  return <Page title="Finance" actions={<ButtonLink variant="primary" to="/club/requests">Purchase queue</ButtonLink>}>
    <InlineError>{change.error}</InlineError>
    <div className="filters">
      <FormField label="Project"><Select value={project} onValueChange={value => setProject(value)}><SelectOption value="">All projects</SelectOption>
        {projects.map(item => <SelectOption key={item.id} value={item.id}>{item.name}</SelectOption>)}</Select></FormField>
      <FormField label="Source"><Select value={source} onValueChange={value => setSource(value)}><SelectOption value="">All sources</SelectOption>
        {sources.map(item => <SelectOption key={item.id} value={item.id}>{item.label}</SelectOption>)}</Select></FormField>
      <FormField label="From"><Input type="date" value={from} onChange={event => setFrom(event.target.value)} /></FormField>
      <FormField label="Through"><Input type="date" value={through} onChange={event => setThrough(event.target.value)} /></FormField>
      {hasFilters && <Button onClick={() => { setProject(''); setSource(''); setFrom(''); setThrough(''); }}>Clear filters</Button>}
    </div>
    <Card as="section" className="finance-allocations"><h2>Allocations</h2>
      {budgets.length ? <>
        <p className="finance-scroll-hint">Scroll to compare amounts <span aria-hidden="true">→</span></p>
        <Table.Root caption="Allocations by project and funding source">
        <Table.Header><Table.Row>
          <Table.ColumnHeaderCell>Project and source</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Allocated</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Committed</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Spent</Table.ColumnHeaderCell>
          <Table.ColumnHeaderCell>Available</Table.ColumnHeaderCell>
        </Table.Row></Table.Header>
        <Table.Body>{budgets.map(item => <Table.Row key={item.id}>
          <Table.RowHeaderCell>
            <span className="allocation-project">{projects.find(row => row.id === item.project)?.name ?? 'Unknown project'}</span>
            <span className="allocation-source">{sources.find(row => row.id === item.source)?.label ?? 'Unknown source'}</span>
          </Table.RowHeaderCell>
          <Table.Cell>{mad(item.allocated)}</Table.Cell>
          <Table.Cell>{mad(item.committed)}</Table.Cell>
          <Table.Cell>{mad(item.spent)}</Table.Cell>
          <Table.Cell>{mad(item.available)}</Table.Cell>
        </Table.Row>)}</Table.Body>
        </Table.Root>
      </> : <Empty title={hasFilters ? 'No allocations match these filters.' : 'No allocations yet.'} />}
    </Card>
    <Card as="section"><h2>Expenses</h2>
      {filtered.length ? <><p>Net total <strong>{mad(filtered.reduce((sum, item) => sum + item.amount, 0))}</strong></p>
        <ul className="unstyled">{filtered.map(item => <li className="row" key={item.id}>
        <Link to={'/club/finance/' + item.id}>{item.description}</Link><span>{dayLabel(item.spent)} · {mad(item.amount)}</span>
        </li>)}</ul></> : <Empty title={hasFilters ? 'No expenses match these filters.' : 'No expenses recorded.'} />}
    </Card>
    <div className="split">
      <Card as="form" className="form" onSubmit={event => {
        const input = fields(event);
        void change.run(() => rpc('create_source',{ source_kind: input.get('kind'), source_label: input.get('label'), sponsor_company: input.get('company') || null }));
      }}>
        <h2>New funding source</h2><FormField label="Label"><Input name="label" maxLength={180} required /></FormField>
        <FormField label="Type"><Select name="kind"><SelectOption value="AUI">AUI</SelectOption><SelectOption value="sponsor">Sponsor</SelectOption><SelectOption value="other">Other</SelectOption></Select></FormField>
        <FormField label="Sponsor, when applicable"><Select name="company"><SelectOption value="">None</SelectOption>
          {companies.map(item => <SelectOption key={item.id} value={item.id}>{item.name}</SelectOption>)}</Select></FormField>
        <Button disabled={change.busy}>Create source</Button>
      </Card>
      <Card as="form" className="form" onSubmit={event => {
        const input = fields(event);
        void change.run(async () => rpc('create_allocation',{ project_id: input.get('project'), source_id: input.get('source'),
          cents: cents(input.get('budget')), starts_on: input.get('starts'), ends_on: input.get('ends') }));
      }}>
        <h2>Allocate funds</h2>
        <FormField label="Project"><Select name="project" required><SelectOption value="">Select project</SelectOption>
          {projects.map(item => <SelectOption key={item.id} value={item.id}>{item.name}</SelectOption>)}</Select></FormField>
        <FormField label="Source"><Select name="source" required><SelectOption value="">Select source</SelectOption>
          {sources.map(item => <SelectOption key={item.id} value={item.id}>{item.label}</SelectOption>)}</Select></FormField>
        <FormField label="Amount, MAD"><Input name="budget" type="number" min={0} step=".01" required /></FormField>
        <FormField label="Starts"><Input name="starts" type="date" required /></FormField><FormField label="Ends"><Input name="ends" type="date" required /></FormField>
        <Button disabled={change.busy}>Create allocation</Button>
      </Card>
    </div>
  </Page>;
}
