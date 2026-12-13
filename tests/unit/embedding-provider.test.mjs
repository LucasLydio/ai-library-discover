import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookContent, contentHash, createEmbeddingProvider, dimensions } from '../../db/embedding-provider.mjs';

test('embedding provider sends bounded model configuration and validates vectors', async () => {
  const provider = createEmbeddingProvider({ OPENAI_API_KEY: 'test-only' }, async (url, options) => {
    assert.equal(url, 'https://api.openai.com/v1/embeddings');
    assert.equal(JSON.parse(options.body).dimensions, dimensions);
    return { ok: true, json: async () => ({ data: [{ embedding: Array(dimensions).fill(0.1) }] }) };
  });
  assert.equal((await provider.embed('catalog metadata')).length, dimensions);
});
test('provider rejects missing credentials, malformed vectors and private error bodies', async () => {
  assert.throws(() => createEmbeddingProvider({}), /OPENAI_API_KEY/);
  for (const vector of [[], Array(dimensions).fill(0), Array(dimensions).fill('1')]) {
    const provider = createEmbeddingProvider({ OPENAI_API_KEY: 'test-only' }, async () => ({ ok: true, json: async () => ({ data: [{ embedding: vector }] }) }));
    await assert.rejects(provider.embed('text'), /invalid_embedding/);
  }
  const provider = createEmbeddingProvider({ OPENAI_API_KEY: 'test-only' }, async () => ({ ok: false, status: 429 }));
  await assert.rejects(provider.embed('text'), /provider_http_429/);
});
test('embedding fingerprint ignores cover edits but tracks semantic content', () => {
  const book = { title: 'Fixture', author: 'Fixture', description: 'Synthetic test data', subjects: [], language: 'en' };
  assert.equal(contentHash(bookContent(book)), contentHash(bookContent({ ...book, cover_url: 'different' })));
  assert.notEqual(contentHash(bookContent(book)), contentHash(bookContent({ ...book, description: 'changed' })));
});
