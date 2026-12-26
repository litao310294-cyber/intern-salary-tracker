// 独立的回环演示。只提供明确列出的静态文件和本机对话，无账号、账本或工作区访问权限。
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const host = '127.0.0.1:17538';
const origin = 'http://' + host;
const ollama = 'http://127.0.0.1:11434/api/';
const model = 'qwen3:0.6b';
const assets = new Map([
  ['/','ledger-demo.html'], ['/ledger-demo.html','ledger-demo.html'],
  ['/ledger-demo.js','ledger-demo.js'], ['/chat-ui.js','chat-ui.js'],
  ['/chat.css','chat.css'], ['/NOTICE.md','../../NOTICE.md'],
  ['/public/pets/deepseek/spritesheet.png','../../public/pets/deepseek/spritesheet.png']
]);
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.md':'text/plain'};
function cleanReply(raw) {
  if (typeof raw !== 'string') return '';
  const tail = raw.split(/<\/think>/i).pop().split(/<think\b/i)[0];
  return tail.trim().slice(0,600);
}
function prompt({ nickname, style, priority, preference, messages }) {
  if (!Array.isArray(messages) || !messages.length || messages.length > 9 ||
      messages.some((m,i) => !m || m.role !== ((messages.length-i)%2 ? 'user' : 'assistant') ||
      typeof m.content !== 'string' || !m.content.trim() || m.content.length > 600) ||
      typeof preference !== 'string' || preference.length > 80 ||
      typeof nickname !== 'string' || !/^[\p{L}\p{N} _-]{1,12}$/u.test(nickname) ||
      !['温柔陪伴','直说重点','轻松幽默'].includes(style) ||
      !['慢慢攒钱','少点外卖','控制冲动购物','保留生活乐趣'].includes(priority)) return null;
  const system = '你叫小鲸，是薪动打卡的中文聊天伙伴。称呼用户为“'+nickname+'”，语气为'+style+
    '。对方当前关心“'+priority+'”。先回应当下的话，闲聊时不要强行聊钱。需要建议时只给一个贴合偏好的具体小行动。'+
    '不能读取或操作账本、设置或银行。不能声称已改账，不能捏造数字。要查账或修改时请用户点下方快捷操作。只用简体中文，简短口语，一至三句话。';
  const turns = messages.map(({role,content}) => ({role,content}));
  turns[0].content = '我的生活偏好是“'+(preference || priority)+'”。\n'+turns[0].content;
  turns.at(-1).content += '\n/no_think';
  return [{ role:'system', content:system+' /no_think' }, ...turns];
}
let busy = false;
async function serve(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  const json = (status, data) => {
    res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
    res.end(JSON.stringify(data));
  };
  if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin) ||
    ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])) return json(403,{});
  if (req.method === 'GET' && req.url === '/favicon.ico') {
    res.writeHead(204);
    return res.end();
  }
  if (req.method === 'GET' && assets.has(req.url)) {
    const file = assets.get(req.url);
    const data = fs.readFileSync(path.join(__dirname,file));
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]});
    return res.end(data);
  }
  if (req.method === 'GET' && req.url === '/model') {
    const r = await fetch(ollama+'tags',{signal:AbortSignal.timeout(2000),redirect:'error'});
    const found = (await r.json()).models.some(m=>m.name===model);
    return json(200,{ ready:found });
  }
  if (req.method !== 'POST' || req.url !== '/talk') return json(404,{});
  if (req.headers.origin !== origin || req.headers['content-type'] !== 'application/json') return json(403,{});
  let data = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 10000) return json(413,{});
  }
  let messages;
  try { messages = prompt(JSON.parse(data)); } catch {}
  if (!messages) return json(400,{});
  if (busy) return json(429,{});
  busy = true;
  try {
    const r = await fetch(ollama+'chat',{method:'POST', redirect:'error',signal:AbortSignal.timeout(45000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify({
        model,messages,stream:false,think:false,options:{num_predict:180,temperature:0.45,num_ctx:4096}
      })});
    if (!r.ok) return json(503,{});
    const text = cleanReply((await r.json()).message?.content);
    return text ? json(200,{text}) : json(503,{});
  } finally { busy=false; }
}
if (require.main === module) {
  http.createServer((req,res)=>serve(req,res).catch(()=>{res.writeHead(503);res.end();}))
    .listen(17538,'127.0.0.1',()=>console.log('薪动打卡 · 本地聊天预览 '+origin));
}
module.exports = { prompt, cleanReply };
