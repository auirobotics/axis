import { unified } from 'npm:unified@11.0.5';
import remarkParse from 'npm:remark-parse@11.0.0';
import remarkGfm from 'npm:remark-gfm@4.0.1';
import { caller, hex, response, service, setting } from '../_shared/services.ts';
import { journalFiles, type JournalDraft, type JournalImage } from '../_shared/journal.ts';
import { readMedia } from '../_shared/r2.ts';
import { secureUrl } from '../_shared/website-media.js';

const repository = '/repos/auirobotics/aui-robotics-website';
const base = 'https://api.github.com';
type Payload = JournalDraft & { id: string; hash: string; branch: string; pr: string | null;
  media: (JournalImage & { key: string; bytes: number })[] };

class GitHubError extends Error {
  constructor(readonly status: number) { super('GitHub returned ' + status); }
}
async function gh(path: string, token: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') {
  const url = new URL(path,base);
  if (url.origin !== base) throw new Error('Invalid GitHub endpoint.');
  const result = await fetch(url,{
    method, redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json', 'X-GitHub-Api-Version': '2022-11-28' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!result.ok) throw new GitHubError(result.status);
  return await result.json();
}

function base64(bytes: Uint8Array) {
  let content = '';
  for (let index = 0; index < bytes.length; index += 8192) content += String.fromCharCode(...bytes.subarray(index,index+8192));
  return btoa(content);
}
const byteText = new TextEncoder();
const utf8b64 = (value: string) => base64(byteText.encode(value));
const base64url = (value: string) => value.replace(/=+$/,'').replaceAll('+','-').replaceAll('/','_');
async function installationToken() {
  const seconds = Math.floor(Date.now()/1000);
  const piped = setting('AXIS_WEBSITE_APP_PRIVATE_KEY').replace(/-----[^-]+-----|\s/g,'');
  const key = await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(piped),value => value.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },false,['sign']);
  const header = base64url(utf8b64(JSON.stringify({ alg: 'RS256',typ: 'JWT' })));
  const claims = base64url(utf8b64(JSON.stringify({ iat: seconds-60,exp: seconds+480,iss: setting('AXIS_WEBSITE_APP_ID') })));
  const message = header + '.' + claims;
  const bytes = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,byteText.encode(message)));
  const id = setting('AXIS_WEBSITE_INSTALLATION_ID');
  if (!/^\d+$/.test(id)) throw new Error('Invalid installation.');
  const token = await gh('/app/installations/' + id + '/access_tokens',
    message + '.' + base64url(base64(bytes)),{ repositories: ['aui-robotics-website'] });
  return token.token as string;
}

async function optional(path: string, token: string) {
  try { return await gh(path,token); }
  catch (error) { if (error instanceof GitHubError && error.status === 404) return null; throw error; }
}

function verifyMarkdown(markdown: string, allowedImages: string[]) {
  const ast = unified().use(remarkParse).use(remarkGfm).parse(markdown.slice(markdown.indexOf('\n---\n') + 5));
  type Node = { type: string; url?: string; alt?: string | null; children?: Node[] };
  function visit(node: Node) {
    if (node.type === 'html' || ['imageReference','linkReference','definition'].includes(node.type)) {
      throw new Error('Use Markdown with explicit public links.');
    }
    if (node.type === 'image' && (!node.alt?.trim() || !allowedImages.includes('public' + node.url))) {
      throw new Error('Use only approved uploaded photos.');
    }
    if (node.type === 'link' && node.url && !secureUrl(node.url) &&
      !node.url.startsWith('#') && !/^mailto:[^\s?]+@[^\s?]+$/.test(node.url)) throw new Error('Unsafe link.');
    node.children?.forEach(visit);
  }
  visit(ast as Node);
}

async function record(entry: Payload, state: { stage: string; pr?: string; sha?: string;
  ci?: string; deployed?: string; error?: string }) {
  const result = await service().rpc('record_publication', {
    publication_id: entry.id, approved_digest: entry.hash, stage: state.stage, pr_url: state.pr || null,
    commit_id: state.sha || null, result_ci: state.ci || null, deployed: state.deployed || null,
    error_kind: state.error || null,
  });
  if (result.error) throw new Error('Could not record publication result.');
}

Deno.serve(async request => {
  const origin = new URL(setting('AXIS_SITE_URL')).origin;
  if (request.headers.get('Origin') !== origin) return response(403,{});
  if (request.method === 'OPTIONS') return response(204,null,origin);
  if (request.method !== 'POST') return response(405,{},origin);
  let entry: Payload | undefined;
  try {
    const raw = await request.text();
    if (raw.length > 1024) return response(413,{},origin);
    const body = JSON.parse(raw);
    const auth = caller(request);
    const read = async () => await auth.rpc('publication_payload',{ post_id: body.id });
    const payload = await read();
    if (payload.error || !payload.data) return response(404,{},origin);
    if (!['publish','status'].includes(body.action)) return response(400,{},origin);
    entry = payload.data as Payload;
    const approved = entry;
    const token = await installationToken();
    const associated = await gh(repository + '/pulls?state=all&head=' + encodeURIComponent('auirobotics:' + approved.branch),token);
    const pull = associated.find((item: { head: { ref: string } }) => item.head.ref === approved.branch);
    if (pull) {
      const [latest, combined] = await Promise.all([
        gh(repository + '/pulls/' + pull.number,token),gh(repository + '/commits/' + pull.head.sha + '/status',token),
      ]);
      const ci = combined.state === 'success' ? 'success' : combined.state === 'failure' ? 'failure' : 'pending';
      let deployed = 'pending';
      if (latest.merged) {
        const live = await fetch('https://www.auirobotics.com/',{ signal: AbortSignal.timeout(8000) });
        if (live.ok && (await live.text()).includes('blog/' + approved.slug)) deployed = 'success';
      }
      await record(approved,{ stage: latest.merged ? deployed === 'success' ? 'live' : 'merged'
        : latest.state === 'closed' ? 'closed' : 'open',
        pr: latest.html_url,sha: latest.head.sha,ci,deployed });
      return response(200,{ pr: latest.html_url },origin);
    }
    if (body.action === 'status') return response(404,{},origin);
    const target = await gh(repository + '/branches/main',token);
    if (target.commit.sha !== setting('AXIS_WEBSITE_VALIDATED_SHA')) {
      throw new Error('Destination HEAD needs a compatibility recheck.');
    }
    const files = journalFiles(approved,approved.media);
    verifyMarkdown(files.markdown,files.images);
    const project = await optional(repository + '/contents/content/projects/' + approved.project + '.md?ref=' + target.commit.sha,token);
    if (!project || /^draft:\s*true\s*$/mi.test(new TextDecoder().decode(Uint8Array.from(
      atob(String(project.content).replaceAll(/\s/g,'')),char => char.charCodeAt(0),
    )))) throw new Error('Choose a published website project.');
    if (await optional(repository + '/contents/' + files.path + '?ref=' + target.commit.sha,token)) {
      throw new Error('The journal slug already exists.');
    }
    const bytes = await Promise.all(approved.media.map(async photo => {
      const buffer = await readMedia(photo.key,photo.bytes);
      if (hex(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer))) !== photo.digest) throw new Error('Photo hash changed.');
      return base64(buffer);
    }));
    const hasApproval = async () => {
      const current = await read();
      if (current.error || current.data?.hash !== approved.hash) throw new Error('Review or permission changed.');
    };
    await hasApproval();
    let branch = await optional(repository + '/git/ref/heads/' + approved.branch,token);
    if (!branch) {
      const list: { path: string; mode: string; type: 'blob'; content?: string; sha?: string }[] = [
        { path: files.path, mode: '100644', type: 'blob', content: files.markdown },
      ];
      for (const [index, image] of files.images.entries()) {
        await hasApproval();
        const blob = await gh(repository + '/git/blobs',token,{ content: bytes[index],encoding: 'base64' });
        list.push({ path: image,mode: '100644',type: 'blob',sha: blob.sha });
      }
      await hasApproval();
      const parent = await gh(repository + '/git/commits/' + target.commit.sha,token);
      const tree = await gh(repository + '/git/trees',token,{ base_tree: parent.tree.sha,tree: list });
      const commit = await gh(repository + '/git/commits',token,{
        message: 'Publish AUI Robotics build log: ' + approved.slug,tree: tree.sha,parents: [target.commit.sha],
      });
      branch = await gh(repository + '/git/refs',token,{ ref: 'refs/heads/' + approved.branch,sha: commit.sha });
    } else {
      const exact = await gh(repository + '/contents/' + files.path + '?ref=' + branch.object.sha,token);
      if (String(exact.content).replaceAll(/\s/g,'') !== utf8b64(files.markdown)) throw new Error('Publication branch contains different content.');
      for (const [index, path] of files.images.entries()) {
        const asset = await gh(repository + '/contents/' + path + '?ref=' + branch.object.sha,token);
        if (String(asset.content).replaceAll(/\s/g,'') !== bytes[index]) throw new Error('Publication branch contains different media.');
      }
    }
    await hasApproval();
    const created = await gh(repository + '/pulls',token,{
      title: 'Build log: ' + approved.title,head: approved.branch,base: 'main',
      body: 'Reviewed Axis build log. Verify the content and exact journal slug before merging.',
    });
    await record(approved,{ stage: 'open',pr: created.html_url,sha: branch.object.sha,ci: 'pending',deployed: 'pending' });
    return response(200,{ pr: created.html_url },origin);
  } catch (error) {
    if (entry) await record(entry,{ stage: 'failed',error: error instanceof GitHubError ? 'github_' + error.status : 'validation_or_service' }).catch(() => {});
    return response(409,{ error: 'Publication could not continue. Review approval, destination compatibility and GitHub status.' },origin);
  }
});
