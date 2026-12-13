import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';

export async function loadLocalIndexingEnv() {
  try {
    const local = parseEnv(await readFile(new URL('../.env.indexing', import.meta.url), 'utf8'));
    for (const name of ['OPENAI_API_KEY', 'INDEX_DATABASE_URL', 'SEARCH_DATABASE_URL', 'INDEX_MAX_BOOKS', 'EMBEDDING_MODEL']) {
      if (Object.hasOwn(local, name)) process.env[name] = local[name];
    }
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
}
