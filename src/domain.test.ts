import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { localDay, safeLink, taskGroups } from './domain.ts';

test('Sunday puts tomorrow and unscheduled work in Later', () => {
  const groups = taskGroups([
    { id: 'next', due: '2026-12-14', priority: 'Urgent' },
    { id: 'prior', due: '2026-12-10', priority: 'Low' },
    { id: 'none', due: null, priority: 'Urgent' },
    { id: 'now', due: '2026-12-13', priority: 'High' },
  ], new Date('2026-12-13T10:00:00Z'));
  assert.deepEqual(groups.map(group => group.entries.map(item => item.id)), [
    ['prior'], ['now'], [], ['next', 'none'],
  ]);
});

test('Monday includes Sunday, sorts priority, and breaks ties by ID', () => {
  const groups = taskGroups([
    { id: 'sunday', due: '2026-12-20', priority: 'High' },
    { id: 'b', due: '2026-12-16', priority: 'Urgent' },
    { id: 'next', due: '2026-12-21', priority: 'Low' },
    { id: 'a', due: '2026-12-16', priority: 'Urgent' },
    { id: 'low', due: '2026-12-16', priority: 'Low' },
  ], new Date('2026-12-14T10:00:00Z'));
  assert.deepEqual(groups.map(group => group.entries.map(item => item.id)), [
    [], [], ['a', 'b', 'low', 'sunday'], ['next'],
  ]);
});

test('work dates follow Casablanca midnight across offset changes', () => {
  assert.equal(localDay(new Date('2026-03-25T23:30:00Z')), '2026-03-26');
  assert.equal(localDay(new Date('2026-02-20T23:30:00Z')), '2026-02-20');
  assert.equal(localDay(new Date('2026-12-13T23:30:00Z')), '2026-12-13');
  assert.equal(localDay(new Date('2026-12-14T00:00:00Z')), '2026-12-14');
});

test('auth and credential-looking parameters are never opened as Markdown links', () => {
  assert.equal(safeLink('https://github.com/auirobotics/axis/issues/1'),
    'https://github.com/auirobotics/axis/issues/1');
  for (const input of ['javascript:alert(1)', 'http://example.invalid', 'https://u@host.invalid',
    'https://host.invalid/?%74oken=abc', 'https://host.invalid/#access_token=abc']) {
    assert.equal(safeLink(input), null, input);
  }
});
