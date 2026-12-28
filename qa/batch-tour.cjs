// Isolated browser test. No external provider requests or production accounts.
const {chromium}=require(process.env.PLAYWRIGHT_CORE||'playwright-core');
const {createTrial}=require('../multiuser');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ops-smoke-'));
const calls=[];
const server=createTrial({dir,keyFile:path.join(dir,'key'),agent:{chat:async()=>{},classify:async(id,rows)=>{calls.push(rows);return {status:200,data:{codes:rows.map(()=> 'food:lunch')}}}}});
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

  const headers={Origin:origin,'X-Workspace':(await registration.json()).user.csrf,'X-Salary-Mail':'1'};
  const rows=Array.from({length:11},(_,i)=>({date:'2026-12-01',type:'expense',account:'cash',amount:1500+i,label:'蓝海工坊'+i,category:'unknown'}));
  const result=await p.request.post(origin+'/api/finance',{headers,data:{action:'add',revision:0,rows}});
  assert(result.ok());
  await p.goto(origin+'/home');
  const act=a=>p.locator('[data-act='+a+']:visible').first().click();
  await act('check');
  await act('batchPrefs');
  await p.check('[name=batchAI]');
  await p.check('[name=autoBatch]');
  await p.click('#submit');
  await p.waitForSelector('[data-act=aiBatch]');
  assert.equal(calls.length,0);
  await act('book');
  await act('check');
  await p.waitForSelector('.suggested');
  assert.equal(calls.length,1);
  assert.equal(calls[0].length,10);
  assert.equal(await p.locator('.review-row').count(),11);
  assert.equal(await p.locator('.suggested').count(),10);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.screenshot({path:path.join(process.env.LEDGER_SHOTS||dir,'batch-review.png')});
  await act('aiBatch');
  await p.click('#submit');
  await p.waitForFunction(()=>document.querySelectorAll('.suggested').length===11);
  assert.equal(calls.length,2);
  assert.equal(calls[1].length,1);
  await act('learnMany');
  await p.click('#submit');
  await p.waitForFunction(()=>document.body.innerText.includes('全部核对完'));
  const data=await (await p.request.get(origin+'/api/finance',{headers})).json();
  assert(data.entries.every(x=>x.override==='food:lunch'));
  const sample={type:'expense',account:'cash',label:'蓝海工坊',merchant:'蓝海工坊',origin:'ali',channel:'支付宝',amount:3200,time:'12:00',category:'unknown'};
  async function add(days,revision){
    const res=await p.request.post(origin+'/api/finance',{headers,data:{action:'add',revision,rows:days.map(day=>({...sample,date:'2026-12-0'+day}))}});
    assert(res.ok());
    await p.reload();
    await act('check');
    return (await res.json()).revision;
  }
  const revision=await add([2],data.revision);
  await act('aiBatch');
  await p.click('#submit');
  await p.waitForSelector('.suggested');
  await add([3,4],revision);
  assert.equal(await p.locator('.review-row:has-text("沿用上次 AI 建议")').count(),2);
  assert.equal(await p.locator('[data-act=aiBatch]').count(),0);
  await act('learnMany');
  assert.equal(await p.locator('#fields input:checked').count(),1);
  await p.click('#cancel');
  await p.click('.book-options summary');
  await act('habits');
  assert((await p.innerText('#fields')).includes('当前复用'));
  await p.screenshot({path:path.join(process.env.LEDGER_SHOTS||dir,'ai-feedback.png')});
  await p.click('#cancel');
  assert.equal(calls.length,3);
  assert.deepEqual(errors,[]);
  console.log('batch browser OK');
 }finally{
  await b?.close();
  server.close(()=>fs.rmSync(dir,{recursive:true,force:true}));
 }
});
