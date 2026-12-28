// Optional offline Edge regression using an existing Playwright installation. No live model or mailbox.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { createTrial } = require('../multiuser'),
  fs = require('fs'),
  path = require('path');
const d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ledger-tour-'));
const out = process.env.LEDGER_SHOTS || d;
const s = createTrial({
  dir: path.join(d, 'trial'),
  keyFile: path.join(d, 'key'),
  agent: { env: {} },
  inboundMail: { secret: '', domain: '' },
});
s.listen(0, '127.0.0.1', async () => {
  const origin = 'http://127.0.0.1:' + s.address().port;
  let b;
  try {
    b = await chromium.launch({ channel: 'msedge', headless: true });
    const p = await b.newPage({
      isMobile: true,
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      locale: 'zh-CN',
    });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message.slice(0, 140)));
    await p.route('**/*', (r) =>
      r.request().url().startsWith(origin) || r.request().url().startsWith('data:')
        ? r.continue()
        : r.abort(),
    );
    p.setDefaultTimeout(7500);
    await p.goto(origin + '/account#login');
    await p.click('[data-action=guest]');
    await p.waitForTimeout(700);
    const assert = require('node:assert/strict'),
      act = async (a) => {
        if(await p.locator('details:not([open]) [data-act='+a+']').count()) await p.click('.book-options summary');
        return p
          .locator('[data-act="' + a + '"]:visible')
          .first()
          .click(); },
      tab = async (i) => {
        if(i===1){await p.click('#nav button:first-child');return act('overview');}
        await p.click('#nav button:nth-child(' + (i===2?1:i) + ')');
      },
      f = (k, v) => p.fill('#modal [name=' + k + ']', v),
      save = async () => {
        await p.click('#submit');
        await p.waitForTimeout(220);
        if (await p.innerText('#error')) throw Error(await p.innerText('#error'));
      };
    const snap = async (name) =>
      p.screenshot({ path: out + '/' + name + '.png', fullPage: name !== 'ledgerNew' });
    for(const [path,title] of [['/?tab=0#ledger','看账'],['/?tab=2','我的'],['/?view=mobile','看账'],['/bank.html','看账']]){
      await p.goto(origin+path);
      await p.waitForSelector('#nav .on');
      assert.equal(await p.innerText('#title'),title);
    }
    await tab(3);
    await p.waitForSelector('#talk');
    await p.reload();
    await p.waitForSelector('#talk');
    await p.goto(origin+'/');
    await p.reload();
    await p.waitForSelector('#rows .item');
    assert.equal(await p.locator('.calendar,.cash-calendar,.dates,[data-act=calDay]').count(),0);
    assert(await p.locator('#rows .item').first().evaluate(el=>el.getBoundingClientRect().top<innerHeight));
    await p.click('#nav button:nth-child(2)');
    await p.waitForSelector('.m-cap-grid');
    await p.screenshot({path:out+'/punch-test.png'});
    await p.click('[data-act=caltoggle]');
    assert(await p.locator('.m-cap-grid [data-act=date]').count()>=28);
    await p.click('[data-act=caltoggle]');
    const selected=await p.getAttribute('.m-cap-grid [data-act=date]','data-val');
    await p.click('.m-cap-grid [data-act=date]');
    await p.waitForSelector('.m-sheet[open]');
    const saved=p.waitForResponse(res=>res.url().endsWith('/api/day') && res.status()===200);
    await p.click('.m-sheet [data-act=punch][data-val=full]');
    await saved;
    await p.waitForTimeout(400);
    await p.click('.m-sheet [data-act=viewday]');
    await p.waitForSelector('#modal[open]');
    assert((await p.innerText('#caption')).includes(selected+' · 全天'));
    await p.click('#fields [data-act=add]');
    assert.equal(await p.inputValue('#fields [name=date]'),selected);
    await p.click('#cancel');
    await p.goto(origin+'/home');
    await p.waitForSelector('#rows');
    console.log((await p.innerText('body')).slice(0, 280));
    for(const skin of ['chatgpt','claude','gemini','qwen','glm','kimi','deepseek']){
      await act('themes');
      await p.click('[data-act=useSkin][data-id='+skin+']');
      await p.waitForSelector('html[data-skin='+skin+']');
      assert.ok((await p.locator('.p-bg-art').getAttribute('style')).includes('/'+skin+'/wallpaper.jpg'));
      if(skin==='kimi'){
        await p.waitForTimeout(200);
        await p.screenshot({path:out+'/ledgerDark.png'});
        await p.goto(origin+'/payroll');
        await p.waitForSelector('html[data-skin=kimi]');
        await p.goto(origin+'/home');
        await p.waitForSelector('html[data-skin=kimi]');
      }
    }
    await p.waitForTimeout(200);
    await snap('ledgerNew');
    await act('add');
    await f('value', '18');
    await f('label', '测试消费');
    await save();
    await act('check');
    await p.screenshot({path:out+'/review.png'});
    await act('keep');
    await save();
    await p.fill('#query','测试消费');
    assert.equal(await p.locator('.review-row').count(),1);
    await act('pickCategory');
    await p.fill('#categoryQuery','12306');
    await p.click('#catGrid button:has-text("火车高铁")');
    await p.waitForSelector('#modal',{state:'hidden'});
    assert.equal(await p.locator('.review-row').count(),0);
    await act('undo');
    await save();
    await p.fill('#query','');
    await p.setViewportSize({width:320,height:700});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=320));
    await p.setViewportSize({width:390,height:844});
    await act('pickCategory');
    await p.screenshot({path:out+'/categories.png'});
    await p.click('#catGrid [data-id=transport]');
    assert.equal(await p.locator('#catGrid button:has-text("火车高铁")').count(),1);
    await p.click('#cancel');
    await act('chooseCategory');
    await p.waitForFunction(()=>document.querySelectorAll('.review-row').length===2);
    await act('undo');
    await save();
    await tab(3);
    await p.fill('#talk input', '记 午餐12，打车23');
    await p.click('#talk button');
    await save();
    await save();
    await tab(2);
    await p.click('#rows button');
    await act('split');
    await f('amount', '3');
    await save();
    await act('undo');
    await save();
    await tab(5);
    await act('move');
    await f('value', '20');
    await save();
    await act('goal');
    await f('target', '2000');
    await f('name', '旅行');
    await save();
    await act('save');
    await f('saved', '100');
    await save();
    await act('bill');
    await f('amount', '19');
    await f('name', '订阅');
    await save();
    await tab(4);
    await act('review');
    await p.click('#cancel');
    await tab(1);
    await act('simulate');
    await f('value', '199');
    await f('hour', '20');
    await save();
    await p.click('#cancel');
    await p.click('#hide');
    assert(!(await p.innerText('body')).includes('19.00'));
    await p.click('#hide');
    await p.setViewportSize({ width: 1260, height: 850 });
    await snap('ledgerNewPC');
    await p.setViewportSize({ width: 320, height: 740 });
    for (let i = 1; i <= 5; i++) {
      await tab(i);
      assert(await p.evaluate(() => innerWidth >= document.body.scrollWidth), 'tab ' + i);
    }
    await tab(2);
    await act('csv');
    await p.setInputFiles('#fields input[type=file]', {
      name: 'test.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('交易时间,交易对方,收/支,金额(元),交易单号\n2025-03-08,咖啡,支出,13,1234'),
    });
    await save();
    await save();
    assert((await p.innerText('body')).includes('咖啡'));
    await p.click('#rows button:has-text("咖啡")');
    await act('refund');
    await f('value', '5');
    await save();
    await p.reload();
    await p.waitForSelector('#rows');
    assert.equal(await p.innerText('#title'),'看账');
    await tab(3);
    await p.fill('#talk input', '把13元改成晚餐');
    await p.click('#talk button');
    await save();
    await tab(2);
    assert((await p.innerText('body')).includes('晚餐'));

    const talk = async (t) => {
      await p.fill('#talk input', t);
      await p.click('#talk button');
      await p.waitForTimeout(120);
    };
    const cancel = () => p.click('#cancel');
    const inside = (a) =>
      p
        .locator('#modal [data-act="' + a + '"]')
        .first()
        .click();
    await tab(1);
    await act('recap');
    await cancel();
    await act('analysis');
    await inside('annual');
    await cancel();
    await act('forecast');
    await cancel();
    await tab(4);
    await act('source');
    await f('name','家教');
    await f('rate','150');
    await f('unit','节');
    await save();
    await p.screenshot({path:out+'/income.png'});
    await tab(3);
    await talk('今天上了三节家教');
    await p.waitForSelector('#earnPreview');
    assert((await p.innerText('#earnPreview')).includes('450'));
    await save();
    await talk('本月应收');
    assert((await p.innerText('#chat')).includes('家教 450') || (await p.innerText('#chat')).includes('家教 ¥450'));
    await tab(4);
    await act('adjust');
    await f('name', '兼职校对');
    await f('rate', '75');
    await f('hours', '2');
    await save();
    await act('payslip');
    assert((await p.innerText('#fields')).includes('兼职校对'));
    await inside('delAdj');
    await save();
    await tab(5);
    await act('profile');
    await f('hours', '150');
    await f('minutes', '20');
    await save();
    await tab(3);
    await talk('这个月吃饭花了多少');
    await talk('那上个月呢');
    assert((await p.innerText('#chat')).includes('餐饮美食'));
    await talk('本月消费多少');
    await talk('把这些归为晚餐');
    await p.waitForSelector('#modal[open]');
    await cancel();
    await tab(2);
    await act('batch');
    await p.check('#fields input[name=c0]');
    await p.selectOption('#fields select[name=work]', 'yes');
    await save();
    await tab(4);
    await act('work');
    assert((await p.innerText('#fields')).includes('150.0'));
    await cancel();
    await tab(2);
    await act('csv');
    const zip = (path, content) => {
      const z = require('node:zlib'),
        v = Buffer.from(content),
        raw = z.deflateRawSync(v),
        name = Buffer.from(path);
      const h = Buffer.alloc(30),
        c = Buffer.alloc(46),
        e = Buffer.alloc(22);
      h.writeUInt32LE(0x04034b50);
      h.writeUInt16LE(8, 8);
      h.writeUInt32LE(z.crc32(v), 14);
      h.writeUInt32LE(raw.length, 18);
      h.writeUInt32LE(v.length, 22);
      h.writeUInt16LE(name.length, 26);
      c.writeUInt32LE(0x02014b50);
      h.copy(c, 6, 4, 30);
      e.writeUInt32LE(0x06054b50);
      e.writeUInt16LE(1, 8);
      e.writeUInt16LE(1, 10);
      e.writeUInt32LE(c.length + name.length, 12);
      e.writeUInt32LE(h.length + name.length + raw.length, 16);
      return Buffer.concat([h, name, raw, c, name, e]);
    };
    const table = [
      ['交易时间', '交易对方', '收/支', '金额(元)', '交易单号'],
      ['2026-03-02 09:19:00', '模拟面包房', '支出', '14.50', '21'],
    ]
      .map(
        (row) =>
          '<row>' + row.map((v) => '<c t="inlineStr"><is><t>' + v + '</t></is></c>').join('') + '</row>',
      )
      .join('');
    const buf = zip(
      'xl/worksheets/sheet1.xml',
      '<worksheet><sheetData>' + table + '</sheetData></worksheet>',
    );
    await p.setInputFiles('#fields input[type=file]', {
      name: 'synthetic.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: buf,
    });
    await save();
    await save();
    assert((await p.innerText('body')).includes('模拟面包房'));
    await tab(1);
    await p.setViewportSize({ width: 390, height: 844 });
    await act('analysis');
    await p.screenshot({ path: out + '/analysisMobile.png' });
    await cancel();
    await act('punch');
    await p.check('#fields input[name=am]');
    await save();
    await act('punch');
    assert(await p.isChecked('#fields input[name=am]'));
    await inside('session');
    await f('rate', '90');
    await f('qty', '2');
    await save();
    await act('punch');
    await inside('delSession');
    await save();
    await tab(5);
    await act('backups');
    await inside('backup');
    await save();
    await act('wish');
    await f('name', '投影仪');
    await f('price', '999');
    await save();
    assert((await p.innerText('body')).includes('投影仪'));
    await act('backups');
    await inside('restore');
    await save();
    assert(!(await p.innerText('body')).includes('投影仪'));
    await act('undo');
    await save();
    assert((await p.innerText('body')).includes('投影仪'));
    await act('sample');
    await save();
    await tab(1);
    await act('weekly');
    await inside('lastWeek');
    await cancel();
    await act('grow');
    await inside('companion');
    await tab(2);
    await act('filter');
    await f('min', '20');
    await save();
    await act('download');
    const exported = p.waitForEvent('download');
    await p.click('#submit');
    await exported;
    await act('check');
    await act('habits');
    assert((await p.innerText('#fields')).includes('自动分类 · 3 笔'));
    await inside('edit');
    assert((await p.innerText('#fields')).includes('人工确认一致'));
    await cancel();
    await act('habits');
    await inside('toggleHabits');
    await save();
    await act('learnMany');
    await save();
    await act('associate');
    await p.selectOption('#modal select[name=other]', { index: 1 });
    await save();
    await tab(1);
    await act('analysis');
    await p.screenshot({ path: out + '/report.png' });
    await cancel();
    await act('weekly');
    await p.screenshot({ path: out + '/weekly.png' });
    await cancel();
    await tab(2);
    await act('csv');
    await p.selectOption('#fields select[name=source]', 'custom');
    await p.setInputFiles('#fields input[type=file]', {
      name: 'bank.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('时间,发生额,名称\n2026/2/26 12:39:01,-20.9,银行映射测试'),
    });
    await save();
    await save();
    for (const [key, value] of [
      ['交易日期', 'c0'],
      ['交易金额', 'c1'],
      ['交易对方', 'c2'],
    ])
      await p.selectOption('#fields select[name="' + key + '"]', value);
    await p.check('#fields input[name=signed]');
    await save();
    await p.check('#fields input[name=i0]');
    await save();
    await p.fill('#query','银行映射测试');
    assert((await p.innerText('#rows')).includes('银行映射测试'));
    assert.deepEqual(errors, []);
    console.log('extended smoke ok');
  } finally {
    await b?.close();
    s.close(() => fs.rmSync(d, { recursive: true, force: true }));
  }
});
