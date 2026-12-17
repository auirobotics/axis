import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

test('feature screens render interactive controls through the shared UI components', () => {
  const root = new URL('./', import.meta.url);
  const nativeControl = /<(?:button|input|select|option|textarea|dialog|table|details|summary|fieldset|legend|label)(?=[\s/>])/g;

  for (const file of readdirSync(root, { encoding: 'utf8', recursive: true })) {
    if (!file.endsWith('.tsx') || file.startsWith('components/ui/')) continue;
    const tags = readFileSync(new URL(file, root), 'utf8').match(nativeControl);
    assert.equal(tags, null, `${file} contains a native control. Use the shared UI component.`);
  }
});
