// Mocked search and feedback only: no provider calls, quota writes or real votes.
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateCatalog} from '../../db/book-csv.mjs';
const books=validateCatalog(await readFile('data/free-tech-books.csv','utf8'),'Official free tech books').books.slice(0,2);
const searchId='2e758eab-744c-46f8-8c7d-d587985b1101';
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const quota={used:0,limit:10,remaining:10,resetsAt:'2099-01-01T00:00:00Z',sharedAvailable:true};
  let searchCalls=0,feedbackCalls=0,fail=false;
  await page.route('**/api/reader/session',r=>r.fulfill({json:{enabled:true,authenticated:true,email:'ui@example.test',csrfToken:'mock-csrf',quota}}));
  await page.route('**/api/reader/search',r=>{searchCalls++;return r.fulfill({json:{books,searchId,status:'ok',quota,coverage:{indexed:94,total:94}}});});
  await page.route('**/api/reader/feedback',r=>{
    feedbackCalls++;
    const body=r.request().postDataJSON();
    assert.equal(body.searchId,searchId);assert.equal(body.bookSlug,books[0].slug);
    assert.equal(r.request().headers()['x-csrf-token'],'mock-csrf');
    return r.fulfill(fail?{status:503,json:{error:'Test failure'}}:{json:{saved:true,verdict:body.verdict}});
  });
  await page.goto('http://localhost:8088/',{waitUntil:'domcontentloaded'});
  await page.getByRole('button',{name:'Start with Python'}).click();
  await page.getByRole('button',{name:'Find my books',exact:true}).click();
  const group=page.getByRole('group',{name:`Rate recommendation: ${books[0].title}`,exact:true});
  const helpful=group.getByRole('button',{name:'Helpful',exact:true});
  const notFit=group.getByRole('button',{name:'Not a fit',exact:true});
  await helpful.click();
  await expect(helpful).toHaveAttribute('aria-pressed','true');
  await expect(group.getByRole('status')).toContainText('saved');
  await helpful.click();
  assert.equal(feedbackCalls,1,'Clicking an already saved vote must not create a request');
  await notFit.click();
  await expect(notFit).toHaveAttribute('aria-pressed','true');
  await expect(helpful).toHaveAttribute('aria-pressed','false');
  fail=true;
  await helpful.click();
  await expect(group.getByRole('status')).toContainText('couldn’t save');
  await expect(notFit).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('progressbar')).toHaveAttribute('value','10');
  assert.equal(searchCalls,1,'Feedback must never repeat the search');
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  const size=await helpful.boundingBox();assert.ok(size.width>=44&&size.height>=44);
  console.log('PASS: save/change feedback, duplicate click suppression, CSRF header, failure state preserves saved vote, unchanged allowance, mobile layout. No live searches or votes.');
}finally{await browser.close();}
