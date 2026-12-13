import {readFile,writeFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import {validateCatalog} from './book-csv.mjs';

const selection=JSON.parse(await readFile('data/focused-books.selection.json','utf8'));
const records=[],evidence=[],rejected=[];
const normalize=value=>value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
const fields=['source_id','title','author','description','isbn','subjects','language','publication_year','cover_url','source_url'];
const quote=value=>'"'+String(value??'').replaceAll('"','""')+'"';
for(const book of selection) {
 try {
  const page=await fetch(book.sourceUrl,{headers:{Accept:'text/html'},signal:AbortSignal.timeout(20000)});
  const doc=new JSDOM(await page.text()).window.document;
  if(!page.ok && !(book.webVerified && page.status===403)) throw Error(`Source HTTP ${page.status}`);
  if(page.ok && !normalize(doc.title+' '+[...doc.querySelectorAll('h1')].map(h=>h.textContent).join(' ')).includes(normalize(book.sourceTitle||book.title))) throw Error('Source title mismatch');
  if(book.authorEvidence && !doc.body.textContent.includes(book.authorEvidence)) throw Error('Author attribution not found');
  const coverUrl=book.coverUrl||new URL(doc.querySelector(book.coverSelector)?.getAttribute('src'),book.sourceUrl).href;
  const cover=await fetch(coverUrl,{headers:{Accept:'image/*'},signal:AbortSignal.timeout(20000)});
  const mime=cover.headers.get('content-type')?.split(';')[0];
  if(!cover.ok || !/^image\/(jpeg|png|webp|gif|avif)$/.test(mime||'')) throw Error(`Cover HTTP ${cover.status}: ${mime}`);
  const reader=cover.body.getReader();const {value}=await reader.read();await reader.cancel();
  if(!value||value.length<24) throw Error('Empty image');
  records.push({source_id:book.id,title:book.title,author:book.author,description:book.description,isbn:book.isbn||'',subjects:book.subjects.join(';'),language:'en',publication_year:book.year||'',cover_url:coverUrl,source_url:book.sourceUrl});
  evidence.push({id:book.id,title:book.title,category:book.category,author:book.author,sourceUrl:book.sourceUrl,sourceTitle:doc.title,
    sourceHttpStatus:page.status,verification:page.ok?'Official author/publisher/institutional page title matched':'Official publisher page verified through web reader; direct HTTP client receives 403',
    coverUrl,coverStatus:cover.status,coverMime:mime,verifiedAt:new Date().toISOString(),access:book.access,
    descriptionPolicy:'Original catalog summary based on source description/topics. No book text imported.',coverRights:'Linked image; no ownership or open license claimed.'});
  console.log(`VERIFIED: ${book.title}`);
 }catch(error){rejected.push({id:book.id,title:book.title,reason:error.message});console.log(`REJECTED: ${book.title}: ${error.message}`);}
}
await writeFile('tmp/focused-verification.json',JSON.stringify({records,evidence,rejected},null,2));
if(rejected.length) throw Error('Review rejected books before importing; no final CSV written');
const csv=fields.join(',')+'\n'+records.map(record=>fields.map(f=>quote(record[f])).join(',')).join('\n')+'\n';
const check=validateCatalog(csv,'Verified Author and Publisher Catalog');
if(check.errors.length) throw Error(check.errors.join('\n'));
await writeFile('data/focused-books.csv',csv);
await writeFile('data/focused-books.provenance.json',JSON.stringify({count:records.length,records:evidence},null,2)+'\n');
console.log(`READY: ${records.length} verified catalog records. No database writes or AI calls.`);
