// Explicit public-source verification. Never imports automatically or calls AI.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';
import { validateCatalog } from './book-csv.mjs';

const source = 'Open Textbook Library';
const selection = JSON.parse(await readFile('data/otl-selection.json','utf8'));
const candidates = new Map(JSON.parse(await readFile('tmp/otl-candidates.json','utf8')).map(b=>[String(b.id),b]));
const verified = [], rejected = [], isbns = new Set();
const normalize = text => text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
const clean = html => new JSDOM(`<body>${html}</body>`).window.document.body.textContent.replace(/\s+/g,' ').trim();
const field = value => `"${String(value ?? '').replaceAll('"','""')}"`;
const headers = ['source_id','title','author','description','isbn','subjects','language','publication_year','cover_url','source_url'];
const toCsv = rows => headers.join(',')+'\n'+rows.map(row=>headers.map(h=>field(row[h])).join(',')).join('\n')+'\n';
const fetchPublic = (url, accept) => fetch(url,{headers:{Accept:accept,'User-Agent':'BookDiscoveryCatalogVerification/1.0'},signal:AbortSignal.timeout(20000)});

for (const [id, topics] of Object.entries(selection)) {
  try {
    const book = candidates.get(id);
    if (!book || book.language !== 'eng') throw Error('Missing English source metadata');
    const authors = book.contributors.filter(c=>/author/i.test(c.contribution)).map(c=>[c.first_name,c.middle_name,c.last_name].filter(Boolean).join(' '));
    if (!authors.length) throw Error('No attributed author in source');
    const canonical = new URL(book.url);
    if (canonical.origin !== 'https://open.umn.edu' || !canonical.pathname.startsWith('/opentextbooks/textbooks/')) throw Error('Unexpected source page');
    const response = await fetchPublic(canonical,'text/html');
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw Error(`Book page HTTP ${response.status}`);
    const doc = new JSDOM(await response.text()).window.document;
    const heading = doc.querySelector('h1')?.textContent?.trim() || '';
    if (!normalize(heading).includes(normalize(book.title))) throw Error(`Page title mismatch: ${heading}`);
    // Body cover representations use stable signed blob IDs. Social-image links
    // can contain short-lived blob-key signatures and must not be persisted.
    const image = doc.querySelector('img[alt^="Read more about"]')?.getAttribute('src')
      || doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
    if (!image) throw Error('No catalog cover image');
    const cover = new URL(image,canonical);
    if (cover.protocol !== 'https:' || /default|placeholder|missing|no.cover|logo/i.test(cover.pathname)) throw Error('Missing or placeholder cover');
    const signed = cover.pathname.split('/redirect/')[1]?.split('/')[0]?.split('--')[0];
    if (signed) {
      const payload = JSON.parse(Buffer.from(signed,'base64url').toString());
      if (payload.exp || payload._rails?.exp) throw Error('Expiring cover link; no permanent representation found');
    }
    const coverResponse = await fetchPublic(cover,'image/*');
    const mime = coverResponse.headers.get('content-type')?.split(';')[0];
    if (!coverResponse.ok || !/^image\/(jpeg|png|webp|gif|avif)$/.test(mime || '')) throw Error(`Cover verification failed: ${coverResponse.status} ${mime}`);
    const reader = coverResponse.body.getReader();
    const {value:prefix} = await reader.read();
    await reader.cancel();
    if (!prefix || prefix.length<24) throw Error('Empty cover response');
    let description = clean(book.description);
    if (description.length < 80) throw Error('Description is too short to be useful');
    if (description.length>4500) {
      const paragraph = description.slice(0,4500);
      const stop = paragraph.lastIndexOf('. ');
      description = stop>100 ? paragraph.slice(0,stop+1) : paragraph.slice(0,paragraph.lastIndexOf(' '));
    }
    const isbn = book.isbn13 || book.isbn10 || '';
    if (isbn && isbns.has(isbn)) throw Error('Duplicate source ISBN in selection');
    const record = {source_id:`otl-${id}`,title:clean(book.title),author:authors.join('; '),description,isbn,
      subjects:[...new Set([...topics,...book.subjects.map(s=>s.name)])].join(';'),language:'en',
      publication_year:'',cover_url:cover.href,source_url:canonical.href};
    const check = validateCatalog(toCsv([record]),source);
    if (check.errors.length) throw Error(check.errors.join('; '));
    if (isbn) isbns.add(isbn);
    verified.push({record,evidence:{catalogId:book.id,apiUrl:`https://open.umn.edu/opentextbooks/textbooks/${id}.json`,
      sourcePage:canonical.href,verifiedHeading:heading,verifiedAt:new Date().toISOString(),
      coverUrl:cover.href,coverMime:mime,coverStatus:coverResponse.status,
      coverPrefixSha256:createHash('sha256').update(prefix).digest('hex'),
      bookLicense:book.license,metadataLicense:'CC0',sourceCopyrightYear:book.copyright_year,publishers:book.publishers.map(p=>p.name),
      readingLinks:book.formats.filter(f=>['Online','PDF','eBook'].includes(f.type)).map(f=>({format:f.type,url:f.url})),
      descriptionPolicy:'Source catalog description, HTML removed; long descriptions shortened at a sentence boundary. No model-generated metadata.'}});
    console.log(`VERIFIED ${id}: ${record.title}`);
  } catch(error) { rejected.push({id,title:candidates.get(id)?.title,reason:error.message}); console.log(`SKIP ${id}: ${error.message}`); }
  // Save progress so an interrupted verification does not lose provenance.
  await writeFile('tmp/otl-verification-progress.json',JSON.stringify({verified,rejected},null,2));
}
if (verified.length<50 || verified.length>90) throw Error(`Only ${verified.length} verified books; review before importing`);
const csv = toCsv(verified.map(v=>v.record));
const validation = validateCatalog(csv,source);
if (validation.errors.length) throw Error(validation.errors.join('\n'));
await writeFile('data/open-tech-books.csv',csv);
await writeFile('data/open-tech-books.provenance.json',JSON.stringify({source,metadataTerms:'https://open.umn.edu/opentextbooks/discovery',
  acquisition:'https://open.umn.edu/opentextbooks/api-docs/index.html',verifiedCount:verified.length,
  verification:'Institutional catalog metadata + matching public HTML heading + successful non-placeholder image response. Full book content and publisher download availability were not independently audited.',
  records:verified.map(v=>v.evidence),rejected},null,2)+'\n');
console.log(`READY: ${verified.length} verified books; ${rejected.length} rejected. No database writes.`);
