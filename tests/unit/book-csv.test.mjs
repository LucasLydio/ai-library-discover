import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, validateCatalog } from '../../db/book-csv.mjs';

test('CSV parser preserves quoted commas, newlines, and escaped quotes with line numbers', () => {
  const rows = parseCsv('title,author,description\r\n"A, B","Author","First line\nSecond ""quoted"" line"\r\n');
  assert.equal(rows[1].line, 2);
  assert.deepEqual(rows[1].fields, ['A, B', 'Author', 'First line\nSecond "quoted" line']);
});

test('catalog validation normalizes ISBN-10 and rejects duplicate identity before writes', () => {
  const csv = 'title,author,description,isbn,source_id\nBook A,Author A,A real description,0306406152,id-1\nBook B,Author B,Another description,9780306406157,id-2\n';
  const { books, errors } = validateCatalog(csv, 'Test catalog');
  assert.equal(books.length, 1);
  assert.equal(books[0].isbn13, '9780306406157');
  assert.match(errors[0], /Line 3: duplicate book/);
});

test('catalog validation reports malformed records and never returns them for import', () => {
  const csv = 'title,author,description,cover_url\nBook A,Author A,Description,http://example.test/cover.jpg\n';
  const { books, errors } = validateCatalog(csv, 'Test catalog');
  assert.equal(books.length, 0);
  assert.match(errors[0], /Line 2: cover_url must be an HTTPS URL/);
  assert.throws(() => parseCsv('title,author\n"unfinished'), /unterminated quoted field/);
});
