import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CopyLink, Empty, InlineError, Logo, Markdown, Page, Status, Unavailable } from './components.tsx';
import { api, binaryFunction, data, rpc, useMutation, useResource, useWorkspace } from './data.ts';
import { dayLabel, localDay } from './domain.ts';
import { PrivateImage, uploadImage } from './media.tsx';
import { journalFiles } from '../supabase/functions/_shared/journal.ts';
import { SelectOption, MultiSelect, Button, ButtonLink, Card, Checkbox, FileInput, FormField, Input, Progress, Select, Textarea } from './components/ui/index.tsx';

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
    <header className="page-heading"><Logo /><Button onClick={() => void signOut().catch(() => setError('Sign-out unavailable. Try again.'))}>Sign out</Button></header>
    <InlineError>{error}</InlineError>
    {result.value === null ? <p>Unavailable or no longer shared.</p> : !result.value
      ? <Status error={result.error} retry={result.retry} /> : <SponsorContent value={result.value} />}
  </main>;
}

function SponsorContent({ value }: { value: SponsorView }) {
  return <Page title={value.heading} intro={'As of ' + dayLabel(value.as_of.slice(0,10))}>
    <Card as="section"><h2>Project progress</h2>
      {value.projects.length ? <div className="project-grid">{value.projects.map(project => <Card as="article" styleType="tile" className="project-card" key={project.name}>
        <h3>{project.name}</h3><p>{project.done} of {project.total} milestones complete</p>
        {project.total > 0 && <Progress max={project.total} value={project.done} aria-label={project.name + ' progress'} />}
      </Card>)}</div> : <Empty title="No published project updates yet." />}
    </Card>
    {value.images.length > 0 && <section className="project-grid" aria-label="Approved images">
      {value.images.map(photo => <Card as="figure" styleType="tile" className="project-card media-preview" key={photo.asset}>
        <PrivateImage id={photo.asset} alt={photo.alt} sponsor /><figcaption>{photo.alt}</figcaption>
      </Card>)}
    </section>}
    {value.journal.length > 0 && <Card as="section"><h2>Journal excerpts</h2>
      {value.journal.map((entry,index) => <article key={index}><h3>{entry.title}</h3><p>{entry.excerpt}</p></article>)}
    </Card>}
    {value.people.length > 0 && <Card as="section"><h2>Contributors</h2><ul>
      {value.people.map((person,index) => <li key={index}>{person.name} · {person.contribution}</li>)}
    </ul></Card>}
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
    <ButtonLink variant="primary" to={'/projects/' + projectId + '/journal/new'}>New build log</ButtonLink>}>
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
    {editable && <Card as="form" className="form" onSubmit={event => {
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
      <FormField label="Title"><Input name="title" defaultValue={post?.title} required maxLength={180} /></FormField>
      <FormField label="Journal slug"><Input name="slug" defaultValue={post?.slug} required maxLength={90} pattern="[a-z0-9]+(-[a-z0-9]+)*" /></FormField>
      <FormField label="Published project slug"><Input name="website_project" defaultValue={post?.website_project} required pattern="[a-z0-9]+(-[a-z0-9]+)*" /></FormField>
      <FormField label="Public byline"><Input name="byline" defaultValue={post?.byline} required maxLength={120} /></FormField>
      <FormField label="Publication date"><Input name="date" type="date" defaultValue={post?.dated || localDay()} required /></FormField>
      <FormField label="Summary"><Textarea name="summary" defaultValue={post?.summary} required maxLength={320} /></FormField>
      <FormField label="Markdown body"><Textarea name="body" defaultValue={post?.body} required maxLength={40000} rows={12} /></FormField>
      <Button variant="primary" loading={change.busy}>Save draft</Button>
    </Card>}
    {post && <Card as="section"><h2>Preview</h2><p>{post.summary}</p><Markdown source={post.body} /></Card>}
    {post && (editable || attachments.length > 0) && <Card as="section">
      <h2>Journal photos</h2>
      {attachments.map(row => <Card as="article" className="media-preview" key={row.id}>
        <PrivateImage id={row.image} alt="Journal attachment" />
        {actor.board && <form className="form" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void change.run(() => rpc('record_image_release',{ image_id: row.image,sponsor_ok: form.has('sponsor'),
            public_ok: form.has('public'),evidence: form.get('evidence'),subjects: [] }));
        }}>
          <FormField label="Release evidence reference"><Input name="evidence" required maxLength={500} /></FormField>
          <FormField checkbox label="Verified public release for this image and every identifiable person"><Checkbox name="public" /></FormField>
          <FormField checkbox label="Separately approved for sponsor sharing"><Checkbox name="sponsor" /></FormField>
          <Button disabled={change.busy}>Record release</Button>
        </form>}
      </Card>)}
      {editable && <form className="form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        const image = fields.get('image');
        if (image instanceof File) void change.run(() => uploadImage(image,'journal',post.id,String(fields.get('alt'))),() => form.reset());
      }}><FormField label="Image"><FileInput name="image" accept="image/jpeg,image/png,image/webp" required /></FormField>
        <FormField label="Image description"><Input name="alt" required maxLength={500} /></FormField><Button disabled={change.busy}>Add image</Button></form>}
    </Card>}
    {post && editable && <Button variant="primary" loading={change.busy} onClick={() => action('submit')}>Submit for Board review</Button>}
    {post && actor.board && post.state === 'submitted' && <Card as="form" className="form" onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      if (form.get('decision') === 'approve') action('approve','',form.has('reviewed'));
      else action('return',String(form.get('note') || ''));
    }}>
      <h2>Review revision {post.revision}</h2>
      <FormField label="Decision"><Select name="decision"><SelectOption value="return">Return for changes</SelectOption><SelectOption value="approve">Approve exact revision</SelectOption></Select></FormField>
      <FormField label="Review notes"><Textarea name="note" maxLength={3000} /></FormField>
      <FormField checkbox label="I reviewed the linked project, public destinations, captions and image rights"><Checkbox name="reviewed" /></FormField>
      <Button variant="primary" loading={change.busy}>Save decision</Button>
    </Card>}
    {post && actor.board && ['approved','failed','open','merged','live'].includes(post.state) && <Card as="section">
      <h2>Website pull request</h2>
      {publication?.pr ? <a href={publication.pr} rel="noreferrer">Open pull request</a>
        : <Button variant="primary" loading={change.busy} onClick={() => gitAction('publish')}>Open website pull request</Button>}
      {publication?.pr && <Button disabled={change.busy} onClick={() => gitAction('status')}>Refresh status</Button>}
      {publication && <p>{publication.state} · CI {publication.ci || 'unknown'} · Deployment {publication.deployment || 'unknown'}</p>}
    </Card>}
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
      <Card as="form" className="form" onSubmit={previewOrPublish}>
        <h2>Approved revision</h2>
        <FormField label="Page link slug"><Input name="slug" required defaultValue={page?.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={90} /></FormField>
        <FormField label="Heading"><Input name="heading" defaultValue={company.name + ' update'} required maxLength={180} /></FormField>
        <MultiSelect label="Funded projects" name="projects">{projects.map(item => <SelectOption key={item.id} value={item.id}>{item.name}</SelectOption>)}</MultiSelect>
        <MultiSelect label="Published journal excerpts" name="posts">{posts.map(item => <SelectOption key={item.id} value={item.id}>{item.title}</SelectOption>)}</MultiSelect>
        <FormField label="Consenting contributor"><Select name="person"><SelectOption value="">None</SelectOption>{people.map(item =>
          <SelectOption key={item.id} value={item.id}>{item.name}</SelectOption>)}</Select></FormField>
        <FormField label="Contribution description"><Input name="contribution" maxLength={320} /></FormField>
        <FormField label="Approved photo record IDs"><Input name="images" /></FormField>
        <FormField checkbox label="I reviewed the exact content and current consent for this sponsor"><Checkbox name="reviewed" /></FormField>
        <div className="actions"><Button value="preview">Preview selection</Button>
          <Button variant="primary" loading={change.busy}>Approve revision</Button></div>
      </Card>
      <div>
        {preview && <Card as="section" className="surface"><h2>{preview.heading}</h2><ul>{preview.projects.map(name => <li key={name}>{name}</li>)}</ul></Card>}
        {page && <Card as="section"><h2>Share this page</h2>
          <p>{location.origin + '/s/' + page.slug}</p>
          <Button onClick={() => void navigator.clipboard.writeText(location.origin + '/s/' + page.slug)
            .then(() => setConfirmation('Sponsor link copied.')).catch(() => setConfirmation('Copy the displayed sponsor address.'))}>Copy sponsor link</Button>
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
            <FormField label="Company contact"><Select name="contact" required><SelectOption value="">Select contact</SelectOption>
              {contacts.map(contact => <SelectOption key={contact.id} value={contact.id}>{contact.name}</SelectOption>)}
            </Select></FormField>
            <FormField label="Expiry, optional"><Input name="expires" type="date" /></FormField>
            <Button disabled={change.busy || !actor.fresh}>Grant access and send link</Button>
          </form>
          <ul className="unstyled">{grants.map(grant => <li className="row" key={grant.id}>
            <span>{contacts.find(item => item.id === grant.contact)?.name || 'Contact'}</span>
            {grant.revoked ? <span>Revoked</span> : <Button disabled={!actor.fresh || change.busy} onClick={() =>
              void change.run(() => rpc('revoke_sponsor_grant',{ grant_id: grant.id }))}>Revoke</Button>}
          </li>)}</ul>
        </Card>}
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
      <Card as="form" className="form" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        void change.run(() => rpc<typeof summary>('contribution_summary',{
          member_id: form.get('person') || actor.person,from_day: form.get('from'),to_day: form.get('through'),
        }),setSummary);
      }}>
        <h2>Contribution summary</h2>
        {reports && <FormField label="Member"><Select name="person" required><SelectOption value="">Select member</SelectOption>{roster.value?.people.map(person =>
          <SelectOption key={person.id} value={person.id}>{person.name}</SelectOption>)}</Select></FormField>}
        <FormField label="From"><Input name="from" type="date" required /></FormField>
        <FormField label="Through"><Input name="through" type="date" defaultValue={localDay()} required /></FormField>
        <Button variant="primary" loading={change.busy}>Calculate</Button>
        {summary && <dl>
          <dt>Credited completed tasks</dt><dd>{summary.tasks}</dd><dt>Hours</dt>
          <dd>{summary.minutes === null ? 'Not logged' : (summary.minutes / 60).toFixed(2)}</dd>
          <dt>Completed events</dt><dd>{summary.events}</dd><dt>Projects joined</dt><dd>{summary.projects}</dd>
        </dl>}
      </Card>
      {reports && <Card as="form" className="form" onSubmit={event => {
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
        <FormField label="Company"><Select name="company" required><SelectOption value="">Select sponsor</SelectOption>{roster.value?.companies.map(company =>
          <SelectOption key={company.id} value={company.id}>{company.name}</SelectOption>)}</Select></FormField>
        <FormField label="From"><Input name="from" type="date" required /></FormField>
        <FormField label="Through"><Input name="through" type="date" defaultValue={localDay()} required /></FormField>
        <FormField label="Report"><Select name="report"><SelectOption value="financial">Financial PDF for Board</SelectOption>
          <SelectOption value="summary">Approved no-money summary</SelectOption></Select></FormField>
        <Button variant="primary" loading={change.busy}>Generate PDF</Button>
      </Card>}
    </div>
  </Page>;
}
