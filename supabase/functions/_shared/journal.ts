import { resolveVideo, secureUrl } from './website-media.js';

export type JournalDraft = {
  slug: string;
  project: string;
  title: string;
  date: string;
  byline: string;
  summary: string;
  body: string;
};
export type JournalImage = { digest: string; alt: string };

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const controlFields = /[\u0000-\u001F\u007F]/u;

export function journalFiles(post: JournalDraft, images: JournalImage[]) {
  if (!slugPattern.test(post.slug) || post.slug.length > 90 || !slugPattern.test(post.project) ||
      !/^\d{4}-\d\d-\d\d$/.test(post.date) || new Date(post.date).toISOString().slice(0,10) !== post.date ||
      !post.title.trim() || !post.byline.trim() || !post.summary.trim() || post.summary.length > 320 ||
      [post.title,post.byline,post.summary].some(field => controlFields.test(field)) ||
      !post.body.trim() || /<[\s/!?]*[\p{L}>]/u.test(post.body) ||
      /\b(?:axis\.auirobotics\.com|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i.test(post.body) ||
      /(?:[?&#])(?:access_token|token_hash|signature|x-amz-[\w-]+|sig)=/i.test(post.body)) {
    throw new Error('Check the metadata, Markdown and public links.');
  }
  for (const line of post.body.split('\n')) {
    const video = /^\s*\[video:\s*([^\]]+)]\(([^)]+)\)\s*$/.exec(line);
    if (video) {
      if (!video[1].trim() || !secureUrl(video[2])) throw new Error('Video needs an accessible title and public HTTPS link.');
      resolveVideo(video[2]);
    }
  }
  const paths = images.map((item,index) => {
    if (!/^[a-f0-9]{64}$/.test(item.digest) || !item.alt.trim() || /[\r\n]/.test(item.alt)) {
      throw new Error('Each image needs a verified hash and alt text.');
    }
    const path = '/uploads/' + post.slug + '/photo-' + (index + 1) + '-' + item.digest.slice(0,12) + '.webp';
    const alt = item.alt.replace(/[\\[\]]/g, '\\$&');
    return { path: 'public' + path, link: '![' + alt + '](' + path + ')' };
  });
  const markdown = [
    '---', 'title: ' + JSON.stringify(post.title), 'date: ' + JSON.stringify(post.date),
    'author: ' + JSON.stringify(post.byline), 'summary: ' + JSON.stringify(post.summary),
    'project: ' + JSON.stringify(post.project), 'tags:', '  - Build log', 'draft: false', '---', '',
    post.body.trim(), '', ...paths.flatMap(item => [item.link, '']),
  ].join('\n');
  return { path: 'content/posts/' + post.slug + '.md', markdown, images: paths.map(item => item.path) };
}
