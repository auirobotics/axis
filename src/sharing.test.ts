import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { journalFiles } from '../supabase/functions/_shared/journal.ts';
import { imageDimensions } from '../supabase/functions/_shared/image-format.ts';

const fixture = { slug: 'axis-test', project: 'atlas-pulse', date: '2026-12-16',
  title: 'Test: engineering notes', byline: 'Sample contributor', summary: 'One build update', body: '## Notes\n\nAll checked.' };

test('journal exports published YAML and only scoped, hashed, captioned media paths', () => {
  const result = journalFiles(fixture,[{ digest: 'a'.repeat(64),alt: 'Test fixture on a bench' }]);
  assert.equal(result.path,'content/posts/axis-test.md');
  assert.deepEqual(result.images,['public/uploads/axis-test/photo-1-aaaaaaaaaaaa.webp']);
  assert.match(result.markdown,/^title: "Test: engineering notes"$/m);
  assert.match(result.markdown,/^tags:\n  - Build log\ndraft: false$/m);
  assert.match(result.markdown,/!\[Test fixture on a bench]\(\/uploads\/axis-test\/photo-1-aaaaaaaaaaaa.webp\)/);
});

test('journal rejects private destinations, unsafe video, HTML and invalid dates', () => {
  for (const body of ['<iframe>secret</iframe>','[video: Demo](https://example.invalid/watch)',
    '[Task](https://axis.auirobotics.com/tasks/private)','[Asset](https://example.invalid/?x-amz-signature=secret)']) {
    assert.throws(() => journalFiles({ ...fixture,body },[]));
  }
  assert.throws(() => journalFiles({ ...fixture,date: '2026-02-29' },[]));
});

test('image parser checks a real PNG and denies format spoofing', async () => {
  const { readFile } = await import('node:fs/promises');
  const image = await readFile(new URL('../public/brand/apple-touch-icon.png',import.meta.url));
  assert.deepEqual(imageDimensions(image,'image/png'),[180,180]);
  assert.throws(() => imageDimensions(image,'image/jpeg'));
});
