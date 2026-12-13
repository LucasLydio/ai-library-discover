import { createHash } from 'node:crypto';

const required = ['title', 'author', 'description'];
const allowed = new Set([...required, 'source_id', 'isbn', 'subjects', 'language', 'publication_year', 'cover_url', 'source_url']);
const normalize = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
const hash = value => createHash('sha256').update(value).digest('hex');

export function parseCsv(input) {
  const rows = [];
  const text = input.replace(/^\uFEFF/, '');
  let fields = [], value = '', quoted = false, closed = false, line = 1, startLine = 1;
  const field = () => { fields.push(value); value = ''; closed = false; };
  const row = () => {
    field();
    if (fields.some(item => item.trim())) rows.push({ line: startLine, fields });
    fields = [];
    startLine = line + 1;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else { value += char; if (char === '\n') line++; }
      continue;
    }
    if (char === ',') { field(); continue; }
    if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row(); line++; startLine = line;
      continue;
    }
    if (closed) throw new Error(`Line ${line}: unexpected text after a quoted field`);
    if (char === '"') {
      if (value !== '') throw new Error(`Line ${line}: quote inside an unquoted field`);
      quoted = true;
    } else value += char;
  }
  if (quoted) throw new Error(`Line ${startLine}: unterminated quoted field`);
  if (fields.length || value.length || closed) row();
  return rows;
}

function isbn13(value) {
  if (!value) return null;
  const compact = value.replace(/[\s-]/g, '').toUpperCase();
  if (/^\d{10}$|^\d{9}X$/.test(compact)) {
    const checksum = [...compact].reduce((sum, char, index) => sum + (char === 'X' ? 10 : Number(char)) * (10 - index), 0);
    if (checksum % 11 !== 0) throw new Error('invalid ISBN-10 checksum');
    const base = `978${compact.slice(0, 9)}`;
    return `${base}${(10 - [...base].reduce((sum, char, index) => sum + Number(char) * (index % 2 ? 3 : 1), 0) % 10) % 10}`;
  }
  if (!/^\d{13}$/.test(compact)) throw new Error('ISBN must have 10 or 13 digits');
  const checksum = [...compact].reduce((sum, char, index) => sum + Number(char) * (index % 2 ? 3 : 1), 0);
  if (checksum % 10 !== 0) throw new Error('invalid ISBN-13 checksum');
  return compact;
}

function httpsUrl(value, label) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !url.hostname || value.length > 2048) throw new Error();
    return url.toString();
  } catch { throw new Error(`${label} must be an HTTPS URL`); }
}

export function validateCatalog(input, sourceName) {
  if (typeof sourceName !== 'string' || !sourceName.trim() || sourceName.length > 120) throw new Error('A source name (1–120 characters) is required');
  const csv = parseCsv(input);
  if (!csv.length) throw new Error('CSV is empty');
  const headers = csv[0].fields.map(item => item.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new Error('CSV has duplicate headers');
  for (const name of headers) if (!allowed.has(name)) throw new Error(`Unknown CSV column: ${name}`);
  for (const name of required) if (!headers.includes(name)) throw new Error(`Missing required CSV column: ${name}`);
  const books = [], errors = [], keys = new Set(), isbns = new Set();
  for (const item of csv.slice(1)) {
    try {
      if (item.fields.length !== headers.length) throw new Error(`expected ${headers.length} columns, found ${item.fields.length}`);
      const data = Object.fromEntries(headers.map((name, index) => [name, item.fields[index].trim()]));
      const title = data.title?.replace(/\s+/g, ' '), author = data.author?.replace(/\s+/g, ' '), description = data.description;
      if (!title || title.length > 300) throw new Error('title must be 1–300 characters');
      if (!author || author.length > 300) throw new Error('author must be 1–300 characters');
      if (!description || description.length > 5000) throw new Error('description must be 1–5000 characters');
      const sourceId = data.source_id || null;
      if (sourceId && sourceId.length > 300) throw new Error('source_id is too long');
      const isbn = isbn13(data.isbn);
      const subjects = data.subjects ? data.subjects.split(';').map(s => s.trim()).filter(Boolean) : [];
      if (subjects.length > 20 || subjects.some(s => s.length > 80)) throw new Error('subjects must have at most 20 values of 80 characters');
      const language = data.language || null;
      if (language && (!/^[a-zA-Z]{2,8}(?:-[a-zA-Z0-9]{1,8})*$/.test(language) || language.length > 35)) throw new Error('invalid language tag');
      const year = data.publication_year ? Number(data.publication_year) : null;
      if (year !== null && (!Number.isInteger(year) || year < 1000 || year > 2100)) throw new Error('publication_year must be between 1000 and 2100');
      const coverUrl = httpsUrl(data.cover_url, 'cover_url');
      const sourceUrl = httpsUrl(data.source_url, 'source_url');
      const source = sourceName.trim();
      const identity = sourceId ? `source:${normalize(source)}:${normalize(sourceId)}` : isbn ? `isbn:${isbn}` : `work:${normalize(title)}:${normalize(author)}:${year ?? ''}`;
      const importKey = hash(identity);
      if (keys.has(importKey) || (isbn && isbns.has(isbn))) throw new Error('duplicate book in this CSV');
      keys.add(importKey); if (isbn) isbns.add(isbn);
      const prefix = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 55).replace(/-$/,'') || 'book';
      books.push({ slug: `${prefix}-${importKey.slice(0, 12)}`, importKey, sourceName: source, sourceId, title, author, description, isbn13: isbn, subjects, language, publicationYear: year, coverUrl, sourceUrl });
    } catch (error) { errors.push(`Line ${item.line}: ${error.message}`); }
  }
  return { books, errors };
}
