import { createHash } from 'node:crypto';

export const dimensions = 1536;
export function bookContent(book) {
  return JSON.stringify({ title: book.title, author: book.author, description: book.description,
    subjects: book.subjects, language: book.language });
}
export const contentHash = text => createHash('sha256').update(text).digest('hex');

export function createEmbeddingProvider(env = process.env, request = fetch) {
  const key = env.OPENAI_API_KEY;
  const model = env.EMBEDDING_MODEL || 'text-embedding-3-small';
  if (!key) throw new Error('OPENAI_API_KEY is required; no fake embeddings are generated');
  return { model, async embed(input) {
    const response = await request('https://api.openai.com/v1/embeddings', {
      method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ input, model, dimensions, encoding_format: 'float' }),
      signal: AbortSignal.timeout(15000), redirect: 'error',
    });
    // Never log provider response bodies: they may contain sensitive data.
    if (!response.ok) throw new Error(`provider_http_${response.status}`);
    const data = await response.json();
    const vector = data?.data?.[0]?.embedding;
    if (!Array.isArray(vector) || vector.length !== dimensions ||
        !vector.every(value => typeof value === 'number' && Number.isFinite(value)) ||
        vector.every(value => value === 0)) throw new Error('invalid_embedding');
    return vector;
  } };
}
