// Public CC0 catalog metadata only. Does not import, scrape book content, or call AI.
import { mkdir, writeFile } from 'node:fs/promises';
const books = new Map();
let next = 'https://open.umn.edu/opentextbooks/subjects/3.json';
for (let page=0; next && page<25; page++) {
  const url = new URL(next);
  if (url.origin !== 'https://open.umn.edu') throw Error('Unexpected pagination host');
  const response = await fetch(url,{ headers:{Accept:'application/json'}, signal:AbortSignal.timeout(20000) });
  if (!response.ok) throw Error(`Catalog HTTP ${response.status}`);
  const data = await response.json();
  for (const { reviews, ...book } of data.data) books.set(book.id,book);
  next = data.links.next;
  console.log(`Catalog page ${page+1}; ${books.size} unique records`);
}
await mkdir('tmp',{recursive:true});
await writeFile('tmp/otl-candidates.json',JSON.stringify([...books.values()],null,2));
console.log([...books.values()].map(b=>`${b.id} | ${b.title} | ${b.language} | authors:${b.contributors.length}`).join('\n'));
