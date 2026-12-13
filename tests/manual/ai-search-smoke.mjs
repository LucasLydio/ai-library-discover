// Explicit live verification: ONE paid query embedding, never run by CI.
import {chromium,expect} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import assert from 'node:assert/strict';

const credentials=parseEnv(await readFile(new URL('../../.env.reader',import.meta.url),'utf8'));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();
  await page.goto('http://localhost:8088/',{waitUntil:'domcontentloaded'});
  await page.getByText(/Sign in to use AI discovery/).click();
  await page.getByLabel('Email',{exact:true}).fill(credentials.READER_EMAIL);
  await page.getByLabel('Password',{exact:true}).fill(credentials.READER_PASSWORD);
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.locator('header').getByRole('button',{name:'Sign out'}).waitFor();
  await page.getByLabel('What would you like to read?').fill('i wanna know more about AI');
  const responsePromise=page.waitForResponse(r=>r.url().endsWith('/api/reader/search')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Find my books',exact:true}).click();
  const response=await responsePromise;
  assert.equal(response.status(),200);
  const result=await response.json();
  assert.deepEqual(result.books.map(b=>b.title),[
    'Artificial Intelligence: Foundations of Computational Agents (Third Edition)',
    'Deep Learning',
    'Interpretable Machine Learning',
  ]);
  assert.deepEqual(result.coverage,{total:94,indexed:94});
  await expect(page.locator('.result-note')).toContainText('Searched 94 of 94');
  await writeFile('tmp/live-ai-search.json',JSON.stringify({query:'i wanna know more about AI',titles:result.books.map(b=>b.title),coverage:result.coverage},null,2));
  await page.locator('header').getByRole('button',{name:'Sign out'}).click();
  await page.getByText(/Sign in to use AI discovery/).waitFor();
  console.log('PASS: exact reported query returns three AI books; all 94 catalog books searched; no unrelated padding.');
}finally{await browser.close();}
