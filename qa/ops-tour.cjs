// Isolated browser test. No external provider requests or production accounts.
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const {createTrial}=require('../multiuser');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ops-smoke-'));
const server=createTrial({dir,keyFile:path.join(dir,'key'),agent:{env:{}}});
server.listen(0,'127.0.0.1',async()=>{
 const origin='http://127.0.0.1:'+server.address().port;
 let b;
 try{
  b=await chromium.launch({channel:'msedge',headless:true});
  const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('dialog',d=>d.accept());
  await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  p.setDefaultTimeout(6500);
  const password='test-admin-password';
  const registration=await p.request.post(origin+'/api/account/register',{headers:{Origin:origin},data:{
    username:'测试管理员',password,invite:fs.readFileSync(path.join(dir,'bootstrap.txt'),'utf8').trim()}});
  assert(registration.ok());
  await p.goto(origin+'/admin');
  await p.waitForSelector('#liveCosts');
  await p.screenshot({path:path.join(process.env.LEDGER_SHOTS||dir,'operations.png')});
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.click('details:has(#aiBudget) summary');
  await p.fill('#aiBudget [name=siteDay]','7');
  await p.click('#aiBudget button');
  await p.waitForFunction(()=>document.querySelector('#liveCosts')?.innerText.includes('/ ¥7'));
  await p.click('[data-action=userView]');
  await p.waitForSelector('#nav');
  await p.click('#nav button:last-child');
  await p.click('a[href="/admin"]');
  await p.fill('#returnAdmin input',password);
  await p.click('#returnAdmin button');
  await p.waitForSelector('#liveCosts');
  await p.click('main [data-action=logout]');
  await p.waitForSelector('#login');
  assert.deepEqual(errors,[]);
  console.log('ops smoke ok');
 }finally{
  await b?.close();
  server.close(()=>fs.rmSync(dir,{recursive:true,force:true}));
 }
});
