import {test,expect} from '@playwright/test';

test('admin CSV preview, escaped metadata, confirmation and retry work on mobile',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const quota={used:0,limit:10,remaining:10,resetsAt:new Date(Date.now()+86400000).toISOString(),sharedAvailable:true};
  const identity={enabled:true,authenticated:true,isAdmin:true,email:'admin@example.test',csrfToken:'test-csrf',quota};
  await page.route('**/api/reader/session',route=>route.fulfill({json:identity}));
  const title='<script>window.catalogInjected=true</script>';
  let imported=false,retried=false,importKey='';
  await page.route('**/api/admin/**',async route=>{
    const request=route.request(),path=new URL(request.url()).pathname;
    if(path==='/api/admin/preview'){
      expect(request.headers()['x-csrf-token']).toBe('test-csrf');
      await route.fulfill({json:{total:1,duplicates:0,records:[{title,author:'Writer',duplicate:false}]}});return;
    }
    if(path==='/api/admin/imports'&&request.method()==='POST'){
      importKey=request.postDataJSON().requestKey;imported=true;
      await route.fulfill({status:202,json:{id:'test-job',inserted:1,skipped:0}});return;
    }
    if(path.endsWith('/retry')){
      retried=true;await route.fulfill({status:202,json:{id:'test-job'}});return;
    }
    await route.fulfill({json:{jobs:imported?[{id:'test-job',source:'Publisher',state:retried?'queued':'failed',inserted:1,skipped:0,ready:0,failed:1,attempts:1,errorCode:retried?null:'indexing_failed'}]:[]}});
  });
  await page.goto('/admin/books');
  await expect(page.getByRole('heading',{name:'1. Preview your CSV'})).toBeVisible();
  await page.getByLabel('Catalog source').fill('Publisher');
  await page.getByLabel('Book CSV').setInputFiles({name:'books.csv',mimeType:'text/csv',buffer:Buffer.from(`title,author,description\n${title},Writer,Description`)});
  await expect(page.getByRole('status')).toContainText('File selected');
  await page.getByRole('button',{name:'Preview books'}).click();
  await expect(page.getByText(title,{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>Object.hasOwn(window,'catalogInjected'))).toBe(false);
  await page.getByRole('button',{name:'Import and queue indexing'}).click();
  await expect(page.getByRole('status')).toContainText('Import saved');
  expect(importKey).toMatch(/^[a-f0-9-]{36}$/);
  await page.getByRole('button',{name:/Retry indexing/}).click();
  await expect(page.getByRole('status')).toContainText('Retry queued');
  expect(retried).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('reader account sees no admin controls',async({page})=>{
  await page.route('**/api/reader/session',route=>route.fulfill({json:{enabled:true,authenticated:true,isAdmin:false,email:'reader@example.test'}}));
  await page.goto('/admin/books');
  await expect(page.getByText('Your account can discover books but does not have permission to import them.')).toBeVisible();
  await expect(page.getByLabel('Book CSV')).toHaveCount(0);
  await expect(page.getByRole('link',{name:'Import books'})).toHaveCount(0);
});
