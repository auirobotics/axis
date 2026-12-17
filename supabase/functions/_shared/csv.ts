export function csvRows(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let quoteClosed = false;
  for (let index = 0; index < text.length; index++) {
    const symbol = text[index];
    if (quoted) {
      if (symbol === '"' && text[index + 1] === '"') {
        field += '"';
        index++;
      } else if (symbol === '"') {
        quoted = false;
        quoteClosed = true;
      } else {
        field += symbol;
      }
    } else if (symbol === ',' || symbol === '\n' || symbol === '\r') {
      row.push(field);
      field = '';
      quoteClosed = false;
      if (symbol !== ',') {
        if (symbol === '\r' && text[index + 1] === '\n') index++;
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else if (symbol === '"' && !field && !quoteClosed) {
      quoted = true;
    } else if (symbol === '"' || quoteClosed) {
      throw new Error('A CSV field has invalid quotes.');
    } else {
      field += symbol;
    }
  }
  if (quoted) throw new Error('A CSV field is missing its closing quote.');
  row.push(field);
  if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2 || rows.length > 501) throw new Error('Include a header and 1–500 data rows.');
  const headers = rows[0];
  if (new Set(headers).size !== headers.length || headers.some(name => !name.trim())) {
    throw new Error('Use unique, non-empty column headers.');
  }
  if (rows.some(row => row.length !== headers.length)) throw new Error('Check rows with missing or extra columns.');
  return rows;
}

export function mappedRows(rows: string[][], mapping: Record<string, unknown>) {
  const headers = rows[0];
  const columns = ['company', 'sector', 'name', 'email', 'currency'].map(field => {
    const name = mapping[field];
    const index = typeof name === 'string' ? headers.indexOf(name) : -1;
    if (field === 'company' && index < 0) throw new Error('Choose the company name column.');
    if (name && index < 0) throw new Error('An assigned header is missing.');
    return [field, index] as const;
  });
  return rows.slice(1).map(row => Object.fromEntries(columns.flatMap(([field, index]) =>
    index < 0 ? [] : [[field, row[index]]],
  )));
}
