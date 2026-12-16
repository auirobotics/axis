import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CopyLink, Empty, InlineError, Page, Status, Unavailable } from './components.tsx';
import { api, data, rpc, useMutation, useResource, useWorkspace } from './data.ts';
import { dayLabel, localDay } from './domain.ts';
import { cents, mad } from './operations.tsx';
import { PrivateImage, uploadImage } from './media.tsx';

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
  return <Page title={title} actions={entry ? <CopyLink /> : club && <Link to="/club/inventory/new" className="button primary">New item</Link>}>
    <InlineError>{change.error}</InlineError>
    {entry && <>
      {entry.photo && <div className="panel media-preview"><PrivateImage id={entry.photo} alt={entry.name} /></div>}
      <p>{entry.category} · {entry.location} · {entry.available} available</p>
      {entry.borrowable && entry.available > 0 && <form className="form panel" onSubmit={event => {
        const input = fields(event);
        void change.run(() => rpc('borrow_item', {
          item_id: entry.id, units_count: Number(input.get('units')), due_back: new Date(String(input.get('due'))).toISOString(),
          loan_id: loanKey.current,
        }), () => { loanKey.current = crypto.randomUUID(); navigate('/me/loans'); });
      }}>
        <h2>Borrow equipment</h2>
        <label>Units<input name="units" type="number" min={1} max={entry.available} defaultValue={1} required /></label>
        <label>Return by, device time<input name="due" type="datetime-local" required /></label>
        <button className="primary" disabled={change.busy}>Borrow</button>
      </form>}
    </>}
    {actor.board && (entry || creating) && <div className="split">
      <form className="panel form" onSubmit={event => {
        const input = fields(event);
        void change.run(() => rpc<string>('save_inventory_item', {
          item_id: entry?.id || itemKey.current, expected: entry?.version || null, details: {
            name: input.get('name'), category: input.get('category'), location: input.get('location'),
            opening: Number(input.get('opening') || 0), threshold: Number(input.get('threshold')), borrowable: input.has('borrowable'),
          },
        }), id => navigate('/inventory/' + id));
      }}>
        <h2>{entry ? 'Catalogue details' : 'Add to catalogue'}</h2>
        <label>Name<input name="name" maxLength={180} defaultValue={entry?.name} required /></label>
        <label>Category<input name="category" maxLength={90} defaultValue={entry?.category} required /></label>
        <label>Location<input name="location" maxLength={160} defaultValue={entry?.location} required /></label>
        {!entry && <label>Starting quantity<input name="opening" type="number" min={0} defaultValue={0} required /></label>}
        <label>Low-stock threshold<input name="threshold" type="number" min={0} defaultValue={entry?.threshold ?? 0} required /></label>
        <label><input type="checkbox" name="borrowable" defaultChecked={entry?.borrowable ?? true} /> Borrowable</label>
        <button disabled={change.busy}>Save item</button>
      </form>
      {entry && <div>
        <form className="form panel" onSubmit={event => {
          const form = event.currentTarget;
          const input = fields(event);
          void change.run(() => rpc('adjust_stock', {
            item_id: entry.id, quantity: Number(input.get('quantity')), explanation: input.get('reason'), operation_id: operation.current,
          }), () => { operation.current = crypto.randomUUID(); form.reset(); });
        }}>
          <h2>Adjust stock</h2>
          <label>Unit change<input name="quantity" type="number" required /></label>
          <label>Reason<input name="reason" maxLength={1000} required /></label>
          <button disabled={change.busy}>Post adjustment</button>
          <button type="button" disabled={change.busy} onClick={() => void change.run(() => rpc('trash_inventory_item', {
            item_id: entry.id, expected: entry.version,
          }), () => navigate('/club/inventory'))}>Move item to trash</button>
        </form>
        <form className="form panel" onSubmit={event => {
          const input = fields(event);
          const file = input.get('photo');
          if (file instanceof File) void change.run(() => uploadImage(file,'inventory',entry.id,String(input.get('alt'))));
        }}>
          <h2>Item photo</h2><label>Photo<input type="file" name="photo" accept="image/png,image/jpeg,image/webp" required /></label>
          <label>Image description<input name="alt" required maxLength={500} /></label><button disabled={change.busy}>Upload photo</button>
        </form>
      </div>}
    </div>}
    {!entry && !creating && <section className="panel"><h2>Catalogue</h2>
      {info.catalogue.length ? <ul className="unstyled">{info.catalogue.map(item => <li key={item.id} className="row">
        <Link to={'/inventory/' + item.id}>{item.name}</Link><span>{item.category} · {item.available} available</span>
      </li>)}</ul> : <Empty title="No equipment recorded." />}
    </section>}
    {!creating && <section className="panel"><h2>Open loans</h2>
      {loans.length ? <ul className="unstyled">{loans.map(loan => <li key={loan.id} className="row">
        <div><Link to={'/inventory/' + loan.item}>{info.catalogue.find(item => item.id === loan.item)?.name || 'Item'}</Link>
          <p>{loan.units} units · Due {dayLabel(loan.due.slice(0,10))}{actor.board ? ' · ' + (info.people.find(person => person.id === loan.borrower)?.name || 'Member') : ''}</p></div>
        <button disabled={change.busy} onClick={() => void change.run(() => rpc('return_item',{ loan_id: loan.id }))}>Return</button>
      </li>)}</ul> : <Empty title="Nothing borrowed." />}
    </section>}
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
    actions={<Link className="button primary" to="/requests/new">New purchase request</Link>}>
    {info.requests.length ? <ul className="unstyled">{info.requests.map(row => <li key={row.id} className="row">
      <Link to={'/requests/' + row.id}>{row.item}</Link><span>{mad(row.cost)} · {row.state}</span>
    </li>)}</ul> : <Empty title="No purchase requests." />}
  </Page>;
  const canEdit = !entry || (entry.requester === actor.person && entry.state === 'pending');
  return <Page title={entry?.item || 'New purchase request'}
    intro={entry ? mad(entry.cost) + ' · ' + entry.state : undefined}
    actions={entry && <CopyLink />}>
    <InlineError>{change.error}</InlineError>
    {entry && <section className="panel"><h2>Request details</h2>
      <p>{entry.reason}</p><p><a href={entry.link} rel="noreferrer">Product link</a></p>
      {entry.response && <p>Decision comment · {entry.response}</p>}
    </section>}
    {canEdit && <form className="panel form" onSubmit={event => {
      const input = fields(event);
      void change.run(async () => rpc<string>('save_purchase_request', {
        request_id: entry?.id || operation.current, expected: entry?.version || null, details: {
          item: input.get('item'), link: input.get('link'), cost: cents(input.get('cost')),
          project: input.get('project'), reason: input.get('reason'),
        },
      }), id => navigate('/requests/' + id));
    }}>
      <label>Item<input name="item" required maxLength={180} defaultValue={entry?.item} /></label>
      <label>HTTPS product link<input name="link" type="url" required maxLength={2048} defaultValue={entry?.link} /></label>
      <label>Estimated cost, MAD<input name="cost" type="number" min=".01" step=".01" required defaultValue={entry && entry.cost / 100} /></label>
      <label>Project<select name="project" defaultValue={entry?.project || ''} required><option value="">Select joined project</option>
        {info.projects.filter(project => info.memberships.some(item => item.project === project.id)).map(project =>
          <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></label>
      <label>Reason<textarea name="reason" required maxLength={5000} defaultValue={entry?.reason} /></label>
      <button className="primary" disabled={change.busy}>{entry ? 'Save request' : 'Submit request'}</button>
    </form>}
    {entry && ((canEdit && entry.state === 'pending') || (actor.board && ['pending','approved'].includes(entry.state))) &&
      <button disabled={change.busy} onClick={() => void change.run(() => rpc('withdraw_purchase_request', {
        request_id: entry.id, expected: entry.version,
      }))}>Withdraw request</button>}
    {entry && actor.board && entry.state === 'pending' && <form className="panel form" onSubmit={event => {
      const input = fields(event);
      void change.run(() => rpc('decide_purchase_request', {
        request_id: entry.id, approve: input.get('decision') === 'approve',
        allocation_id: input.get('allocation') || null, decision_comment: input.get('comment'),
        override_note: input.get('override') || null, expected: entry.version,
      }));
    }}>
      <h2>Board decision</h2>
      <label>Decision<select name="decision"><option value="approve">Approve</option><option value="reject">Reject</option></select></label>
      <label>Allocation for approval<select name="allocation"><option value="">Select an allocation</option>
        {info.budget.filter(item => item.project === entry.project).map(item => <option key={item.id} value={item.id}>
          {item.starts} to {item.ends} · {mad(item.available)} available</option>)}
      </select></label>
      <label>Decision comment<textarea name="comment" required maxLength={5000} /></label>
      <label>Override reason if allocation is short<input name="override" maxLength={1000} /></label>
      <button disabled={change.busy}>Save decision</button>
    </form>}
    {entry && actor.board && entry.state === 'approved' && <div className="split">
      <form className="panel form" onSubmit={event => {
        const input = fields(event);
        const file = input.get('image');
        if (file instanceof File) void change.run(() => uploadImage(file,'receipt',entry.id,String(input.get('alt'))),setReceipt);
      }}>
        <h2>Verify receipt</h2>
        <label>Receipt image<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
        <label>Description<input name="alt" required maxLength={500} /></label>
        <button disabled={change.busy}>Verify image</button>
        {receipt && <div className="media-preview"><PrivateImage id={receipt} alt="Purchase receipt" /></div>}
      </form>
      <form className="panel form" onSubmit={event => {
        const input = fields(event);
        void change.run(async () => rpc('post_purchase', {
          request_id: entry.id, receipt_id: receipt, actual: cents(input.get('amount')), spent_on: input.get('date'),
          override_note: input.get('override') || null, operation_id: posting.current,
          stock_item_id: input.get('inventory') || null, stock_units: input.get('units') ? Number(input.get('units')) : null,
        }));
      }}>
        <h2>Post purchase</h2>
        <label>Actual cost, MAD<input name="amount" type="number" min=".01" step=".01" required /></label>
        <label>Purchase date<input name="date" type="date" defaultValue={localDay()} required /></label>
        <label>Inventory item, optional<select name="inventory"><option value="">No stock movement</option>
          {info.inventory.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>Units purchased<input name="units" type="number" min={1} /></label>
        <label>Override reason if allocation is short<input name="override" maxLength={1000} /></label>
        <button className="primary" disabled={change.busy || !receipt}>Post verified purchase</button>
      </form>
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
    <section className="panel media-preview"><PrivateImage id={record.receipt} alt="Purchase receipt" /></section>
    {!record.reverses && !expenses.some(item => item.reverses === record.id) && <form className="panel form" onSubmit={event => {
      const input = fields(event);
      void change.run(() => rpc('reverse_expense', { expense_id: record.id, explanation: input.get('reason'), operation_id: crypto.randomUUID() }));
    }}><label>Reason for reversal<textarea name="reason" maxLength={5000} required /></label>
      <button disabled={change.busy}>Post reversal</button></form>}
  </Page>;
  const filtered = expenses.filter(item => (!project || item.project === project) && (!source || item.source === source)
    && (!from || item.spent >= from) && (!through || item.spent <= through));
  const budgets = totals.filter(item => (!project || item.project === project) && (!source || item.source === source)
    && (!from || item.ends >= from) && (!through || item.starts <= through));
  return <Page title="Finance" actions={<Link className="button primary" to="/club/requests">Purchase queue</Link>}>
    <InlineError>{change.error}</InlineError>
    <div className="filters">
      <label>Project<select value={project} onChange={event => setProject(event.target.value)}><option value="">All projects</option>
        {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Source<select value={source} onChange={event => setSource(event.target.value)}><option value="">All sources</option>
        {sources.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      <label>From<input type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label>Through<input type="date" value={through} onChange={event => setThrough(event.target.value)} /></label>
    </div>
    <section className="panel"><h2>Allocations</h2><ul className="unstyled">{budgets.map(item => <li className="row" key={item.id}>
      <span>{projects.find(projectRow => projectRow.id === item.project)?.name} · {sources.find(sourceRow => sourceRow.id === item.source)?.label}</span>
      <span>Allocated {mad(item.allocated)} · Committed {mad(item.committed)} · Spent {mad(item.spent)} · Available {mad(item.available)}</span>
    </li>)}</ul></section>
    <section className="panel"><h2>Expenses</h2><p>Net total {mad(filtered.reduce((sum, item) => sum + item.amount, 0))}</p>
      <ul className="unstyled">{filtered.map(item => <li className="row" key={item.id}>
        <Link to={'/club/finance/' + item.id}>{item.description}</Link><span>{dayLabel(item.spent)} · {mad(item.amount)}</span>
      </li>)}</ul>
    </section>
    <div className="split">
      <form className="panel form" onSubmit={event => {
        const input = fields(event);
        void change.run(() => rpc('create_source',{ source_kind: input.get('kind'), source_label: input.get('label'), sponsor_company: input.get('company') || null }));
      }}>
        <h2>New funding source</h2><label>Label<input name="label" maxLength={180} required /></label>
        <label>Type<select name="kind"><option>AUI</option><option value="sponsor">Sponsor</option><option value="other">Other</option></select></label>
        <label>Sponsor, when applicable<select name="company"><option value="">None</option>
          {companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button disabled={change.busy}>Create source</button>
      </form>
      <form className="panel form" onSubmit={event => {
        const input = fields(event);
        void change.run(async () => rpc('create_allocation',{ project_id: input.get('project'), source_id: input.get('source'),
          cents: cents(input.get('budget')), starts_on: input.get('starts'), ends_on: input.get('ends') }));
      }}>
        <h2>Allocate funds</h2>
        <label>Project<select name="project" required><option value="">Select project</option>
          {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Source<select name="source" required><option value="">Select source</option>
          {sources.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label>Amount, MAD<input name="budget" type="number" min={0} step=".01" required /></label>
        <label>Starts<input name="starts" type="date" required /></label><label>Ends<input name="ends" type="date" required /></label>
        <button disabled={change.busy}>Create allocation</button>
      </form>
    </div>
  </Page>;
}
