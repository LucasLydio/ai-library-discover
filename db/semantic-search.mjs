import { dimensions } from './embedding-provider.mjs';

// Conservative, catalog-specific retrieval policy, calibrated on the checked-in
// probes. These scores are NOT probabilities and must be re-evaluated as data changes.
export const relevancePolicy = Object.freeze({ version: 1, minimumSimilarity: 0.30, minimumRelativeSimilarity: 0.75 });
export function selectRelevantBooks(candidates, limit) {
  if (!candidates.length) return [];
  const floor = Math.max(relevancePolicy.minimumSimilarity, Number(candidates[0].similarity) * relevancePolicy.minimumRelativeSimilarity);
  return candidates.filter(book => Number.isFinite(book.similarity) && book.similarity >= floor).slice(0,limit);
}

export function validateSearch(query, limit) {
  if (typeof query !== 'string' || query.trim().length < 3 || query.length > 500) {
    throw new Error('Enter a book request between 3 and 500 characters');
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) throw new Error('Result limit must be 1-10');
}

export async function searchBooks(client, provider, query, limit = 5) {
  validateSearch(query, limit);
  // Avoid paying for an embedding if there are no compatible indexed candidates.
  const eligible = await client.query(`SELECT count(*)::int AS total,
    count(*) FILTER(WHERE b.indexing_status='ready' AND e.model=$1)::int AS indexed
    FROM books b LEFT JOIN book_embeddings e ON e.book_id=b.id`, [provider.model]);
  const coverage = eligible.rows[0];
  if (!coverage.indexed) return { method: 'vector', model: provider.model, books: [], status: 'not_indexed', coverage };
  const vector = await provider.embed(query.trim());
  if (!Array.isArray(vector) || vector.length !== dimensions ||
      !vector.every(n => typeof n === 'number' && Number.isFinite(n)) || vector.every(n => n === 0)) {
    throw new Error('invalid_embedding');
  }
  // Exact cosine retrieval; no approximate index needed for this small catalog.
  const result = await client.query(`SELECT b.slug,b.title,b.author,b.description,b.subjects,b.cover_url AS "coverUrl",b.source_url AS "sourceUrl",
      1 - (e.embedding <=> $1::vector) AS similarity
    FROM books b JOIN book_embeddings e ON e.book_id=b.id
    WHERE b.indexing_status='ready' AND e.model=$2
    ORDER BY e.embedding <=> $1::vector,b.id LIMIT $3`, [JSON.stringify(vector), provider.model, limit]);
  const books = selectRelevantBooks(result.rows,limit);
  return { method: 'vector', model: provider.model, status: books.length ? 'ok' : 'no_match', books, coverage };
}
