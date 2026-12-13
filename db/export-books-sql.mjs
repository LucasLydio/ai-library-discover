import { readFile, writeFile } from 'node:fs/promises';
import { validateCatalog } from './book-csv.mjs';

const args = process.argv.slice(2);
const option = name => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const file = args[0], source = option('--source'), output = option('--output'), updateCovers = args.includes('--update-covers');
if (!file || !source || !output) {
  console.error('Usage: npm run books:export-sql -- path/to/books.csv --source "Source name" --output path/to/import.sql [--update-covers]');
  process.exit(1);
}

const quote = value => {
  if (value === null) return 'NULL';
  if (typeof value === 'number') return String(value);
  if (value.includes('\0')) throw new Error('NUL bytes are not allowed in PostgreSQL text');
  return `'${value.replaceAll("'", "''")}'`;
};

try {
  const { books, errors } = validateCatalog(await readFile(file, 'utf8'), source);
  if (errors.length) throw new Error(`${errors.length} invalid row(s):\n${errors.join('\n')}`);
  const columns = 'slug,import_key,source_name,source_id,title,author,description,isbn13,subjects,language,publication_year,cover_url,source_url';
  const lines = ['SET standard_conforming_strings = on;', 'BEGIN;'];
  for (const book of books) {
    const values = [book.slug, book.importKey, book.sourceName, book.sourceId, book.title, book.author, book.description, book.isbn13];
    const subjects = book.subjects.length ? `ARRAY[${book.subjects.map(quote).join(',')}]::text[]` : 'ARRAY[]::text[]';
    const sqlValues = [...values.map(quote), subjects, ...[book.language, book.publicationYear, book.coverUrl, book.sourceUrl].map(quote)];
    lines.push(`INSERT INTO books (${columns}) VALUES (${sqlValues.join(',')}) ON CONFLICT DO NOTHING;`);
  }
  if (updateCovers) for (const book of books) {
    if (book.coverUrl) lines.push(`UPDATE books SET cover_url=${quote(book.coverUrl)}, updated_at=now() WHERE import_key=${quote(book.importKey)} AND cover_url IS DISTINCT FROM ${quote(book.coverUrl)};`);
  }
  lines.push('COMMIT;', '');
  await writeFile(output, lines.join('\n'), { encoding: 'utf8', flag: 'wx' });
  console.log(`Validated ${books.length} books; wrote an idempotent SQL import to ${output}.`);
} catch (error) { console.error(error.message); process.exitCode = 1; }
