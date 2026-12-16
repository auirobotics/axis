import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CopyLink, Empty, InlineError, Logo, Markdown, Page, Status, Unavailable } from './components.tsx';
import { api, binaryFunction, data, rpc, useMutation, useResource, useWorkspace } from './data.ts';
import { dayLabel, localDay } from './domain.ts';
import { PrivateImage, uploadImage } from './media.tsx';
import { journalFiles } from '../supabase/functions/_shared/journal.ts';

type Journal = { id: string; project: string; website_project: string; author: string; slug: string; byline: string;
  title: string; summary: string; body: string; dated: string; revision: number; state: string;
  version: number; review_note: string | null };
type Publication = { post: string; revision: number; pr: string | null; state: string; ci: string | null;
  deployment: string | null; error_code: string | null };
type SponsorView = { heading: string; as_of: string;
  projects: { name: string; done: number; total: number }[];
  journal: { title: string; excerpt: string }[];
  people: { name: string; contribution: string }[];
  images: { asset: string; alt: string }[] };

export function SponsorPage({ slug }: { slug: string }) {
  const { signOut } = useWorkspace();
  const [error,setError] = useState('');
  const result = useResource('sponsor:' + slug,() => rpc<SponsorView | null>('sponsor_page',{ page_slug: slug }));
  return <main className="sign-in" id="main">
    <header className="page-heading"><Logo /><button onClick={() => void signOut().catch(() => setError('Sign-out unavailable. Try again.'))}>Sign out</button></header>
    <InlineError>{error}</InlineError>
    {result.value === null ? <p>Unavailable or no longer shared.</p> : !result.value
      ? <Status error={result.error} retry={result.retry} /> : <SponsorContent value={result.value} />}
  </main>;
}

function SponsorContent({ value }: { value: SponsorView }) {
  return <Page title={value.heading} intro={'As of ' + dayLabel(value.as_of.slice(0,10))}>
    <section className="panel"><h2>Project progress</h2>
      {value.projects.length ? <div className="project-grid">{value.projects.map(project => <article className="project-card" key={project.name}>
        <h3>{project.name}</h3><p>{project.done} of {project.total} milestones complete</p>
        {project.total > 0 && <progress max={project.total} value={project.done} aria-label={project.name + ' progress'} />}
      </article>)}</div> : <Empty title="No published project updates yet." />}
    </section>
    {value.images.length > 0 && <section className="project-grid" aria-label="Approved images">
      {value.images.map(photo => <figure className="project-card media-preview" key={photo.asset}>
        <PrivateImage id={photo.asset} alt={photo.alt} sponsor /><figcaption>{photo.alt}</figcaption>
      </figure>)}
    </section>}
    {value.journal.length > 0 && <section className="panel"><h2>Journal excerpts</h2>
      {value.journal.map((entry,index) => <article key={index}><h3>{entry.title}</h3><p>{entry.excerpt}</p></article>)}
    </section>}
    {value.people.length > 0 && <section className="panel"><h2>Contributors</h2><ul>
      {value.people.map((person,index) => <li key={index}>{person.name} · {person.contribution}</li>)}
    </ul></section>}
  </Page>;
}

export function JournalScreen({ queue, create }: { queue?: boolean; create?: boolean }) {
  const { postId, projectId } = useParams();
  const { actor } = useWorkspace();
  const [message,setMessage] = useState('');
  const key = useRef(crypto.randomUUID());
  const navigate = useNavigate();
  const change = useMutation();
  const result = useResource('journal:' + (postId || projectId || 'queue'),async () => {
    const request = api.from('posts').select('*');
    const [posts, publications, gallery] = await Promise.all([
      data<Journal[]>((projectId ? request.eq('project',projectId) : request).order('dated',{ ascending: false })),
      data<Publication[]>(api.from('publications').select('post,revision,pr,state,ci,deployment,error_code')),
      data<{ id: string; image: string; post: string }[]>(api.from('galleries').select('id,image,post').not('post','is',null)),
    ]);
    return { posts,publications,gallery };
  });
  if (!result.value) return <Page title="Journal"><Status error={result.error} retry={result.retry} /></Page>;
  const { posts,publications,gallery } = result.value;
  const post = posts.find(row => row.id === postId);
  if (postId && !post) return <Unavailable />;
  if (!post && !create) return <Page title={queue ? 'Publication review' : 'Project journal'} actions={projectId &&
    <Link className="button primary" to={'/projects/' + projectId + '/journal/new'}>New build log</Link>}>
    {posts.length ? <ul className="unstyled">{posts.map(row => <li key={row.id} className="row">
      <Link to={'/journal/' + row.id}>{row.title}</Link><span>{row.state} · Revision {row.revision}</span>
    </li>)}</ul> : <Empty title="No journal entries." />}
  </Page>;
  const attachments = gallery.filter(row => row.post === post?.id);
  const publication = publications.find(row => row.post === post?.id && row.revision === post?.revision);
  const editable = !post || ['draft','changes'].includes(post.state);
  function action(name: string,note = '',approved = false) {
    if (!post) return;
    void change.run(() => rpc('review_journal',{ post_id: post.id,action: name,expected: post.version,note,reviewed: approved }));
  }
  function gitAction(name: 'publish' | 'status') {
    void change.run(async () => {
      const answer = await api.functions.invoke('publication',{ body: { action: name,id: post!.id } });
      if (answer.error) throw new Error('Review the publication state and verified website destination before retrying.');
      return answer.data;
    },() => setMessage(name === 'publish' ? 'Publication pull request recorded.' : 'Publication status updated.'));
  }
  return <Page title={post?.title || 'New build log'} intro={post && ('Revision ' + post.revision + ' · ' + post.state)} actions={post && <CopyLink />}>
    <InlineError>{change.error}</InlineError><p role="status">{message}</p>
    {post?.review_note && <p>{post.review_note}</p>}
    {editable && <form className="form panel" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const value = {
        slug: String(form.get('slug')), project: String(form.get('website_project')), title: String(form.get('title')),
        byline: String(form.get('byline')), summary: String(form.get('summary')), body: String(form.get('body')),
        date: String(form.get('date')),
      };
      void change.run(async () => {
        journalFiles(value,[]);
        return rpc<string>('save_journal',{ post_id: post?.id || key.current,project_id: post?.project || projectId,
          expected: post?.version || null,details: { ...value,website_project: value.project } });
      },id => navigate('/journal/' + id));
    }}>
      <label>Title<input name="title" defaultValue={post?.title} required maxLength={180} /></label>
      <label>Journal slug<input name="slug" defaultValue={post?.slug} required maxLength={90} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
      <label>Published project slug<input name="website_project" defaultValue={post?.website_project} required pattern="[a-z0-9]+(-[a-z0-9]+)*" /></label>
      <label>Public byline<input name="byline" defaultValue={post?.byline} required maxLength={120} /></label>
      <label>Publication date<input name="date" type="date" defaultValue={post?.dated || localDay()} required /></label>
      <label>Summary<textarea name="summary" defaultValue={post?.summary} required maxLength={320} /></label>
      <label>Markdown body<textarea name="body" defaultValue={post?.body} required maxLength={40000} rows={12} /></label>
      <button className="primary" disabled={change.busy}>Save draft</button>
    </form>}
    {post && <section className="panel"><h2>Preview</h2><p>{post.summary}</p><Markdown source={post.body} /></section>}
    {post && (editable || attachments.length > 0) && <section className="panel">
      <h2>Journal photos</h2>
      {attachments.map(row => <article className="panel media-preview" key={row.id}>
        <PrivateImage id={row.image} alt="Journal attachment" />
        {actor.board && <form className="form" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void change.run(() => rpc('record_image_release',{ image_id: row.image,sponsor_ok: form.has('sponsor'),
            public_ok: form.has('public'),evidence: form.get('evidence'),subjects: [] }));
        }}>
          <label>Release evidence reference<input name="evidence" required maxLength={500} /></label>
          <label><input type="checkbox" name="public" /> Verified public release for this image and every identifiable person</label>
          <label><input type="checkbox" name="sponsor" /> Separately approved for sponsor sharing</label>
          <button disabled={change.busy}>Record release</button>
        </form>}
      </article>)}
      {editable && <form className="form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        const image = fields.get('image');
        if (image instanceof File) void change.run(() => uploadImage(image,'journal',post.id,String(fields.get('alt'))),() => form.reset());
      }}><label>Image<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
        <label>Image description<input name="alt" required maxLength={500} /></label><button disabled={change.busy}>Add image</button></form>}
    </section>}
    {post && editable && <button className="primary" disabled={change.busy} onClick={() => action('submit')}>Submit for Board review</button>}
    {post && actor.board && post.state === 'submitted' && <form className="panel form" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      if (form.get('decision') === 'approve') action('approve','',form.has('reviewed'));
      else action('return',String(form.get('note') || ''));
    }}>
      <h2>Review revision {post.revision}</h2>
      <label>Decision<select name="decision"><option value="return">Return for changes</option><option value="approve">Approve exact revision</option></select></label>
      <label>Review notes<textarea name="note" maxLength={3000} /></label>
      <label><input type="checkbox" name="reviewed" />I reviewed the linked project, public destinations, captions and image rights</label>
      <button className="primary" disabled={change.busy}>Save decision</button>
    </form>}
    {post && actor.board && ['approved','failed','open','merged','live'].includes(post.state) && <section className="panel">
      <h2>Website pull request</h2>
      {publication?.pr ? <a href={publication.pr} rel="noreferrer">Open pull request</a>
        : <button className="primary" disabled={change.busy} onClick={() => gitAction('publish')}>Open website pull request</button>}
      {publication?.pr && <button disabled={change.busy} onClick={() => gitAction('status')}>Refresh status</button>}
      {publication && <p>{publication.state} · CI {publication.ci || 'unknown'} · Deployment {publication.deployment || 'unknown'}</p>}
    </section>}
  </Page>;
}

export function ShareSponsor() {
  const { companyId } = useParams();
  const change = useMutation();
  const { actor } = useWorkspace();
  const [confirmation,setConfirmation] = useState('');
  const [preview,setPreview] = useState<{ heading: string; projects: string[] }>();
  const info = useResource('sponsor administration:' + companyId,async () => {
    const [company,projects,posts,people,contacts,page] = await Promise.all([
      data<{ id: string; name: string } | null>(api.from('companies').select('id,name').eq('id',companyId!).maybeSingle()),
      data<{ id: string; name: string }[]>(api.from('projects').select('id,name').order('name')),
      data<{ id: string; title: string }[]>(api.from('posts').select('id,title').eq('state','live').order('dated')),
      data<{ id: string; name: string }[]>(api.from('people').select('id,name').eq('kind','internal').eq('status','Active').order('name')),
      data<{ id: string; email: string; name: string }[]>(api.from('contacts').select('id,email,name').eq('company',companyId!)),
      data<{ id: string; slug: string } | null>(api.from('pages').select('id,slug').eq('company',companyId!).maybeSingle()),
    ]);
    const grants = page ? await data<{ id: string; contact: string; revoked: string | null }[]>(
      api.from('grants').select('id,contact,revoked').eq('page',page.id),
    ) : [];
    return { company,projects,posts,people,contacts,page,grants };
  });
  if (!info.value) return <Page title="Sponsor page"><Status error={info.error} retry={info.retry} /></Page>;
  const { company,projects,posts,people,contacts,page,grants } = info.value;
  if (!company) return <Unavailable />;
  function previewOrPublish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const selected = form.getAll('projects');
    const previewed = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'preview';
    if (previewed) {
      setPreview({ heading: String(form.get('heading')),projects: projects.filter(item => selected.includes(item.id)).map(item => item.name) });
      return;
    }
    const person = String(form.get('person') || '');
    void change.run(() => rpc('publish_sponsor_page',{
      company_id: company!.id,page_slug: form.get('slug'),heading_text: form.get('heading'),project_ids: selected,
      post_ids: form.getAll('posts'),people_cards: person ? [{ person,contribution: form.get('contribution') }] : [],
      gallery_ids: String(form.get('images') || '').split(/[\s,]+/).filter(Boolean),reviewed: form.has('reviewed'),
    }),() => setConfirmation('Sponsor revision approved.'));
  }
  return <Page title={company.name + ' sponsor page'} actions={<Link to={'/club/sponsors/' + company.id}>Company</Link>}>
    <InlineError>{change.error}</InlineError><p role="status">{confirmation}</p>
    <div className="split">
      <form className="panel form" onSubmit={previewOrPublish}>
        <h2>Approved revision</h2>
        <label>Page link slug<input name="slug" required defaultValue={page?.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={90} /></label>
        <label>Heading<input name="heading" defaultValue={company.name + ' update'} required maxLength={180} /></label>
        <label>Funded projects<select name="projects" multiple>{projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Published journal excerpts<select name="posts" multiple>{posts.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label>Consenting contributor<select name="person"><option value="">None</option>{people.map(item =>
          <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Contribution description<input name="contribution" maxLength={320} /></label>
        <label>Approved photo record IDs<input name="images" /></label>
        <label><input type="checkbox" name="reviewed" /> I reviewed the exact content and current consent for this sponsor</label>
        <div className="actions"><button value="preview">Preview selection</button>
          <button className="primary" disabled={change.busy}>Approve revision</button></div>
      </form>
      <div>
        {preview && <section className="panel surface"><h2>{preview.heading}</h2><ul>{preview.projects.map(name => <li key={name}>{name}</li>)}</ul></section>}
        {page && <section className="panel"><h2>Share this page</h2>
          <p>{location.origin + '/s/' + page.slug}</p>
          <button onClick={() => void navigator.clipboard.writeText(location.origin + '/s/' + page.slug)
            .then(() => setConfirmation('Sponsor link copied.')).catch(() => setConfirmation('Copy the displayed sponsor address.'))}>Copy sponsor link</button>
          <form className="form" onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const contact = contacts.find(item => item.id === form.get('contact'));
            if (!contact) return;
            void change.run(async () => {
              const result = await api.functions.invoke('identity',{ body: { action: 'sponsor-invite',email: contact.email,
                page: page.id,contact: contact.id,expires: form.get('expires') ? new Date(String(form.get('expires'))).toISOString() : null } });
              if (result.error) throw new Error('Confirm a fresh sign-in and review the selected contact.');
              return result.data;
            },value => setConfirmation(value?.sent ? 'Sponsor invitation sent.' : 'Sponsor grant saved. Check invitation delivery.'));
          }}>
            <label>Company contact<select name="contact" required><option value="">Select contact</option>
              {contacts.map(contact => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
            </select></label>
            <label>Expiry, optional<input name="expires" type="date" /></label>
            <button disabled={change.busy || !actor.fresh}>Grant access and send link</button>
          </form>
          <ul className="unstyled">{grants.map(grant => <li className="row" key={grant.id}>
            <span>{contacts.find(item => item.id === grant.contact)?.name || 'Contact'}</span>
            {grant.revoked ? <span>Revoked</span> : <button disabled={!actor.fresh || change.busy} onClick={() =>
              void change.run(() => rpc('revoke_sponsor_grant',{ grant_id: grant.id }))}>Revoke</button>}
          </li>)}</ul>
        </section>}
      </div>
    </div>
  </Page>;
}

export function Contributions({ reports }: { reports?: boolean }) {
  const { actor } = useWorkspace();
  const change = useMutation();
  const [summary,setSummary] = useState<{ tasks: number; minutes: number | null; events: number; projects: number }>();
  const roster = useResource('report roster',async () => {
    if (!actor.board) return { people: [],companies: [] };
    const [people,companies] = await Promise.all([
      data<{ id: string; name: string }[]>(api.from('people').select('id,name').eq('kind','internal').order('name')),
      data<{ id: string; name: string }[]>(api.from('companies').select('id,name').order('name')),
    ]);
    return { people,companies };
  });
  return <Page title={reports ? 'Reports' : 'My contributions'}>
    <InlineError>{change.error}</InlineError>
    {!roster.value && <Status error={roster.error} retry={roster.retry} />}
    <div className="split">
      <form className="panel form" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void change.run(() => rpc<typeof summary>('contribution_summary',{
          member_id: form.get('person') || actor.person,from_day: form.get('from'),to_day: form.get('through'),
        }),setSummary);
      }}>
        <h2>Contribution summary</h2>
        {reports && <label>Member<select name="person" required><option value="">Select member</option>{roster.value?.people.map(person =>
          <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
        <label>From<input name="from" type="date" required /></label>
        <label>Through<input name="through" type="date" defaultValue={localDay()} required /></label>
        <button className="primary" disabled={change.busy}>Calculate</button>
        {summary && <dl>
          <dt>Credited completed tasks</dt><dd>{summary.tasks}</dd><dt>Hours</dt>
          <dd>{summary.minutes === null ? 'Not logged' : (summary.minutes / 60).toFixed(2)}</dd>
          <dt>Completed events</dt><dd>{summary.events}</dd><dt>Projects joined</dt><dd>{summary.projects}</dd>
        </dl>}
      </form>
      {reports && <form className="panel form" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const financial = form.get('report') === 'financial';
        void change.run(() => binaryFunction('report',{ company: form.get('company'),
          from: form.get('from'),through: form.get('through'),financial }),pdf => {
          const url = URL.createObjectURL(pdf);
          const download = document.createElement('a');
          download.href = url; download.download = financial ? 'axis-financial-report.pdf' : 'axis-sponsor-summary.pdf';
          download.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
        });
      }}>
        <h2>Sponsor reports</h2>
        <label>Company<select name="company" required><option value="">Select sponsor</option>{roster.value?.companies.map(company =>
          <option key={company.id} value={company.id}>{company.name}</option>)}</select></label>
        <label>From<input name="from" type="date" required /></label>
        <label>Through<input name="through" type="date" defaultValue={localDay()} required /></label>
        <label>Report<select name="report"><option value="financial">Financial PDF for Board</option>
          <option value="summary">Approved no-money summary</option></select></label>
        <button className="primary" disabled={change.busy}>Generate PDF</button>
      </form>}
    </div>
  </Page>;
}
