import { readFile, stat } from 'node:fs/promises';
import pg from 'pg';
import { validateCatalog } from './book-csv.mjs';

const args = process.argv.slice(2);
const option = name => { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : undefined; };
const file = args[0], source = option('--source'), dryRun = args.includes('--dry-run'), updateCovers = args.includes('--update-covers');
const updateMetadata = args.includes('--update-metadata');
if (!file || !source || args.some(arg => arg.startsWith('--') && !['--source', '--dry-run', '--update-covers', '--update-metadata'].includes(arg)) || args.includes('--source') && !option('--source')) {
  console.error('Usage: npm run books:import -- path/to/books.csv --source "Library name" [--dry-run] [--update-covers] [--update-metadata]');
  process.exit(1);
}
try {
  if ((await stat(file)).size > 20 * 1024 * 1024) throw new Error('CSV exceeds 20 MB; split it into smaller files');
  const { books, errors } = validateCatalog(await readFile(file, 'utf8'), source);
  if (errors.length) throw new Error(`${errors.length} invalid row(s):\n${errors.join('\n')}`);
  if (dryRun) { console.log(`Validated ${books.length} book(s); no database writes.`); process.exit(0); }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for import');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      let inserted = 0;
      const columns = 'slug,import_key,source_name,source_id,title,author,description,isbn13,subjects,language,publication_year,cover_url,source_url';
      for (let offset = 0; offset < books.length; offset += 100) {
        const batch = books.slice(offset, offset + 100);
        const values = batch.flatMap(book => [book.slug, book.importKey, book.sourceName, book.sourceId, book.title, book.author, book.description, book.isbn13, book.subjects, book.language, book.publicationYear, book.coverUrl, book.sourceUrl]);
        const placeholders = batch.map((_, index) => `(${Array.from({ length: 13 }, (__, col) => `$${index * 13 + col + 1}`).join(',')})`).join(',');
        const result = await client.query(`INSERT INTO books (${columns}) VALUES ${placeholders} ON CONFLICT DO NOTHING RETURNING id`, values);
        inserted += result.rowCount;
      }
      let updatedCovers = 0;
      let updatedMetadata = 0;
      if (updateMetadata) for (const book of books) {
        const result = await client.query(`UPDATE books SET title=$2,author=$3,description=$4,
          subjects=$5,language=$6,publication_year=$7,source_url=$8,updated_at=now()
          WHERE import_key=$1 AND ROW(title,author,description,subjects,language,publication_year,source_url)
          IS DISTINCT FROM ROW($2::text,$3::text,$4::text,$5::text[],$6::text,$7::integer,$8::text)`,
        [book.importKey,book.title,book.author,book.description,book.subjects,book.language,book.publicationYear,book.sourceUrl]);
        updatedMetadata += result.rowCount;
      }
      if (updateCovers) for (const book of books) {
        if (!book.coverUrl) continue;
        const result = await client.query('UPDATE books SET cover_url=$1, updated_at=now() WHERE import_key=$2 AND cover_url IS DISTINCT FROM $1', [book.coverUrl, book.importKey]);
        updatedCovers += result.rowCount;
      }
      await client.query('COMMIT');
      console.log(`Validated ${books.length}; inserted ${inserted}; already present ${books.length - inserted}; covers updated ${updatedCovers}; metadata updated ${updatedMetadata}.`);
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  } finally { await pool.end(); }
} catch (error) { console.error(error.message); process.exitCode = 1; }
