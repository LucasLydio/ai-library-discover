import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateUpload} from '../../db/catalog-import.mjs';
import {dailyIndexLimit} from '../../db/catalog-worker.mjs';

test('web uploads enforce book, byte, metadata and URL bounds before writes',()=>{
  assert.equal(validateUpload('title,author,description\nBook,Writer,A useful book','Test').length,1);
  assert.throws(()=>validateUpload('title,author,description','Test'),/1 and 100/);
  assert.throws(()=>validateUpload('x'.repeat(1024*1024+1),'Test'),/1 MB/);
  assert.throws(()=>validateUpload('title,author,description\n'+Array.from({length:101},(_,i)=>`Book ${i},Writer,Description`).join('\n'),'Test'),/1 and 100/);
  assert.throws(()=>validateUpload('title,author,description,source_url\nBook,Writer,Description,javascript:alert(1)','Test'),/HTTPS/);
  assert.throws(()=>validateUpload('title,author,description\n"Unclosed','Test'),/unterminated/);
  assert.throws(()=>validateUpload('title,author,description\nBook,Writer,Description',''),/source name/);
  assert.throws(()=>dailyIndexLimit({INDEX_DAILY_LIMIT:'0'}),/1-1000/);
});
