import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { csvRows, mappedRows } from '../supabase/functions/_shared/csv.ts';

test('50 company records retain header mapping, quoted commas, CRLF and Unicode', () => {
  const csv = '\ufeffCompany,Field,Contact\r\n' + Array.from({ length: 50 }, (_, index) =>
    '"Société ' + index + ', Maroc",Robotics,"Lead ""A"""',
  ).join('\r\n');
  const records = mappedRows(csvRows(csv), { company: 'Company', sector: 'Field', name: 'Contact' });
  assert.equal(records.length, 50);
  assert.deepEqual(records.at(0), { company: 'Société 0, Maroc', sector: 'Robotics', name: 'Lead "A"' });
});

test('CSV checks column count and invalid quotes', () => {
  assert.throws(() => csvRows('Company,Field\n"a","b"extra'));
  assert.throws(() => csvRows('Company,Field\nAAA,BBB,CCC'));
});
