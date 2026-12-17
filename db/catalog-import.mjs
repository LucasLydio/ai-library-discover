import { createHash, randomUUID } from 'node:crypto';
import { validateCatalog } from './book-csv.mjs';

export const uploadByteLimit = 1024 * 1024;
export const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export class ImportError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export function validateUpload(csv, source) {
  if (typeof csv !== 'string' || Buffer.byteLength(csv, 'utf8') > uploadByteLimit) throw new ImportError('CSV must be at most 1 MB');
  let result;
  try { result = validateCatalog(csv, source); } catch (error) { throw new ImportError(error.message); }
  if (result.errors.length) throw new ImportError(result.errors.slice(0, 10).join('\n'));
  if (!result.books.length || result.books.length > 100) throw new ImportError('Upload between 1 and 100 books');
  return result.books;
}

export async function previewImport(pool, books) {
  const existing = await pool.query(`SELECT import_key,isbn13,source_name,source_id FROM books
    WHERE import_key=ANY($1::text[]) OR isbn13=ANY($2::text[]) OR (source_name=$3 AND source_id=ANY($4::text[]))`,
  [books.map(b => b.importKey), books.map(b => b.isbn13).filter(Boolean), books[0].sourceName, books.map(b => b.sourceId).filter(Boolean)]);
  const records = books.map(book => ({ title: book.title, author: book.author, duplicate: existing.rows.some(row =>
    row.import_key === book.importKey || book.isbn13 && row.isbn13 === book.isbn13 || book.sourceId && row.source_name === book.sourceName && row.source_id === book.sourceId) }));
  return { records, total: books.length, duplicates: records.filter(r => r.duplicate).length };
}

// Caller owns the transaction: accepted records and durable queue entries commit together.
export async function enqueueImport(client, books, readerId, requestKey) {
  const digest = createHash('sha256').update(JSON.stringify(books)).digest('hex');
  const id = randomUUID();
  const created = await client.query(`INSERT INTO catalog_import_jobs(id,created_by,request_key,payload_hash,source_name)
    VALUES($1,$2,$3,$4,$5) ON CONFLICT(created_by,request_key) DO NOTHING RETURNING id`, [id,readerId,requestKey,digest,books[0].sourceName]);
  if (!created.rowCount) {
    const { rows: [existing] } = await client.query('SELECT id,payload_hash FROM catalog_import_jobs WHERE created_by=$1 AND request_key=$2', [readerId,requestKey]);
    if (existing.payload_hash !== digest) throw new ImportError('This request ID belongs to a different upload', 409);
    return { id: existing.id, repeated: true };
  }
  const queued = await client.query("SELECT count(*)::int AS count FROM catalog_import_jobs WHERE state IN ('queued','running')");
  if (queued.rows[0].count > 5) throw new ImportError('The import queue is full. Wait for existing jobs.', 429);
  let inserted = 0;
  for (const b of books) {
    const record = await client.query(`INSERT INTO books(slug,import_key,source_name,source_id,title,author,description,isbn13,subjects,language,publication_year,cover_url,source_url)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT DO NOTHING RETURNING id`,
    [b.slug,b.importKey,b.sourceName,b.sourceId,b.title,b.author,b.description,b.isbn13,b.subjects,b.language,b.publicationYear,b.coverUrl,b.sourceUrl]);
    if (record.rowCount) {
      inserted++;
      await client.query('INSERT INTO catalog_import_items(job_id,book_id) VALUES($1,$2)', [id,record.rows[0].id]);
    }
  }
  await client.query(`UPDATE catalog_import_jobs SET inserted=$2,skipped=$3,state=$4 WHERE id=$1`, [id,inserted,books.length-inserted,inserted ? 'queued' : 'completed']);
  return { id, inserted, skipped: books.length-inserted };
}
