'use strict';

// Browser, local API and the read-only day report share the same accounting rules.
const Money = (() => {
  // Persist stable codes. A bare code still represents an older, unsplit category.
  // Children have a local key, label and optional evidence in the notification.
  const groups = {
    food: ['餐饮美食', [
      ['breakfast', '早餐', /早餐|早饭|早点/], ['lunch', '午餐', /午餐|午饭/],
      ['dinner', '晚餐', /晚餐|晚饭/], ['delivery', '外卖', /外卖|饿了么/],
      ['canteen', '食堂', /食堂/], ['drinks', '咖啡茶饮', /咖啡|奶茶|茶饮|瑞幸|蜜雪冰城|星巴克/],
      ['snack', '小吃甜点', /甜品|甜点|夜宵|小吃|烘焙|蛋糕/],
      ['dining', '餐厅快餐', /餐厅|饭店|饭馆|快餐|面馆|面食|包子|烧烤|麻辣烫|火锅|肯德基|麦当劳/]
    ], /餐饮/],
    transport: ['交通出行', [
      ['metro', '地铁', /地铁|轨道交通/], ['bus', '公交', /公交/],
      ['ride', '打车', /出租车|出租汽车|滴滴出行|网约车|网约汽车/],
      ['bike', '骑行', /共享单车|哈啰骑行|美团单车/], ['rail', '火车高铁', /铁路客票|12306|高铁票/],
      ['toll', '通行费', /通行费|高速公路|ETC扣费/i], ['parking', '停车费', /停车费|停车场/],
      ['transit', '乘车码公交卡', /乘车码|乘车费|公交一卡通|交通联合|天津通卡|天津城市一卡通|银联乘车/]
    ], /公共交通/],
    shopping: ['购物日用', [
      ['fresh', '生鲜菜场', /生鲜|菜市场|买菜|蔬菜|水果店|果蔬|农贸市场/],
      ['market', '超市便利店', /超市|便利店/], ['necessities', '日用品', /日用品|杂货铺/],
      ['clothes', '服饰鞋包', /服饰|服装|鞋店|优衣库/], ['beauty', '美妆护理', /美妆|化妆品|理发|美发/],
      ['digital', '数码家电', /数码|家电|电器城|手机维修|电脑维修|小米之家|苹果专卖/],
      ['mall', '百货网购', /百货|商场|京东商城|天猫超市/]
    ]],
    living: ['居住缴费', [
      ['rent', '房租', /房租|租房|公寓租金/], ['water', '水费', /水费/],
      ['power', '电费', /电费/], ['gas', '燃气费', /燃气费|天然气费/],
      ['phone', '话费宽带', /宽带费|话费|中国移动|中国联通|中国电信/],
      ['property', '物业费', /物业费/], ['home', '家居维修', /家具|家居|家政|搬家费|房屋维修/]
    ]],
    health: ['医疗健康', [
      ['hospital', '看病挂号', /(?<!宠物)医院|门诊|口腔|挂号费|诊所/],
      ['medicine', '药品', /药房|药店|大药堂/], ['exam', '体检', /体检/],
      ['sport', '运动健身', /健身|游泳馆|羽毛球|篮球馆|瑜伽|体育馆|运动场/]
    ], /医疗/],
    learning: ['学习办公', [
      ['books', '书籍教材', /书店|图书|教材/], ['class', '课程培训', /学费|课程费|培训费|教育培训/],
      ['exam', '考试考证', /考试费|报名费/], ['office', '文具打印', /文具|打印店|复印店|办公用品/]
    ]],
    fun: ['休闲娱乐', [
      ['game', '游戏充值', /游戏充值|游戏点卡|游戏道具|点券|王者荣耀|原神充值|Steam游戏|腾讯游戏|网游充值/i],
      ['film', '电影演出', /电影票|电影院|影城|剧场|演唱会/], ['party', '聚会玩乐', /剧本杀|密室逃脱|KTV|网咖|网吧|游乐园|台球/i],
      ['stream', '直播打赏', /直播打赏|抖币充值/], ['hobby', '兴趣爱好']
    ]],
    subscription: ['会员订阅', [
      ['media', '影音会员', /视频会员|音乐会员|爱奇艺会员|腾讯视频VIP/i],
      ['software', '软件云服务', /云盘会员|软件订阅|云服务费|iCloud\+/i],
      ['renew', '自动续费', /自动续费|自动续订|连续包[月季年]|会员续费/], ['other', '其他订阅', /会员订阅|订阅费/]
    ]],
    ai: ['AI 消费', [
      ['api', 'API 中转', /API|中转站|OpenAI|Anthropic|DeepSeek|硅基流动|SiliconFlow|Token/i],
      ['sub', 'AI 会员', /ChatGPT|Claude|Gemini|Cursor|Copilot|Midjourney|Perplexity/i],
      ['gpu', '算力服务器', /AutoDL|腾讯云|阿里云|算力|GPU/i],
      ['other', '其他 AI']
    ], /\bAI\b|大模型|人工智能/i],
    social: ['人情往来', [
      ['gift', '礼物鲜花', /礼品店|鲜花店|花店|礼物/], ['occasion', '红包随礼', /礼金|随礼|份子钱|发红包/],
      ['family', '孝亲家用'], ['treat', '请客聚餐']
    ]],
    travel: ['旅游度假', [
      ['stay', '酒店民宿', /住宿费|酒店|民宿|旅馆/], ['plane', '机票', /航空公司|机票/],
      ['ticket', '景区门票', /景区|景点门票|旅游门票/], ['tour', '跟团度假', /旅行社|度假村/]
    ]],
    vehicle: ['汽车养护', [
      ['fuel', '加油', /加油站|中国石油|中国石化/], ['charge', '充电', /充电桩|汽车充电/],
      ['repair', '保养洗车', /汽车保养|汽车维修|洗车/], ['insurance', '车险', /车险/]
    ]],
    pet: ['宠物饲养', [
      ['food', '宠物食品', /猫粮|狗粮|宠物食品/], ['care', '宠物看病', /宠物医院/],
      ['goods', '用品洗护', /猫砂|宠物用品|宠物美容/]
    ], /宠物/],
    other: ['其他消费', [
      ['express', '快递邮寄', /快递费|邮寄费|顺丰速运/], ['fee', '手续费', /手续费/],
      ['donation', '公益捐赠', /捐赠|公益捐款/], ['misc', '临时杂项']
    ]],
    unknown: ['待分类', []]
  };
  const purchases = Object.keys(groups);
  const labels = Object.fromEntries(purchases.map(key => [key, groups[key][0]]));
  Object.assign(labels, { transfer: '转账', income: '其他入账', salary: '工资', refund: '退款', ignored: '不计收支', pending: '待核对' });
  const subcategories = Object.fromEntries(purchases.map(key => [
    key, groups[key][1].map(([id, label]) => ({ code: key + ':' + id, label }))
  ]));
  function display(code) {
    const group = code.split(':')[0];
    const sub = subcategories[group]?.find(s => s.code === code);
    return sub ? labels[group] + ' / ' + sub.label : labels[group];
  }
  function selection(code) {
    return { category: code.split(':')[0], code };
  }
  const isPurchaseCode = code => typeof code === 'string' && purchases.some(key =>
    key === code || subcategories[key].some(s => s.code === code));
  function matchText(text) {
    const found = [];
    for (const [key, [, children, general]] of Object.entries(groups)) {
      const child = children.find(([, , regex]) => regex?.test(text));
      if (child) found.push({ ...selection(key + ':' + child[0]), match: child[2].exec(text)[0] });
      else if (general?.test(text)) found.push({ ...selection(key), match: general.exec(text)[0] });
    }
    return found;
  }
  // A channel alone cannot identify a recurring merchant.
  function merchantKey(item) {
    if (item.kind !== 'debit' || !item.merchant) return '';
    const value = item.merchant.normalize('NFKC').toLowerCase().replace(/\s/g, '');
    const name = value.replace(/^(?:财付通支付科技|支付宝\(中国\)网络技术|支付宝支付科技|北京钱袋宝支付技术|武汉合众易宝科技)有限公司/, '')
      .replace(/^(?:(?:微信支付|财付通|支付宝|云闪付|银联|美团支付|抖音支付|合众易宝|钱袋宝|网联|微信|特约商户|快捷支付|商户消费|支付机构|扫码支付|条码支付|网络支付)[-－_—.*:/]*)+/, '');
    if (name.length < 2 || !/[a-z\u4e00-\u9fff]/.test(name) || /^(?:扫二维码付款|扫码付款|二维码付款|付款码支付)$/.test(name) ||
        /^(?:抖音|美团|腾讯|个人|未知|消费|商户|支付|付款|收款码|收款|转账|零钱|二维码收款|商户支付|有限公司|无备注|订单号.*|编号.*)$/.test(name)) return '';
    return value;
  }

  function applyRules(items, merchants = []) {
    const exactMap = new Map();
    const merchantMap = new Map();
    for (const rule of merchants) {
      if (rule.amount == null) merchantMap.set(rule.key, rule.category);
      else if (Number.isSafeInteger(rule.amount) && rule.amount > 0) {
        exactMap.set(rule.key + '#' + rule.amount, rule.category);
      }
    }
    return items.map(({ merchantAmountCategory, merchantCategory, ...item }) => {
      const key = merchantKey(item);
      if (!key) return item;
      const exact = item.amount > 0 ? exactMap.get(key + '#' + item.amount) : undefined;
      const general = merchantMap.get(key);
      if (isPurchaseCode(exact)) item.merchantAmountCategory = exact;
      if (isPurchaseCode(general)) item.merchantCategory = general;
      return item;
    });
  }
  const localTime = ms => new Date(ms + 8 * 3600000).toISOString().replace('T', ' ');
  const dateOf = item => item.date || localTime(item.received).slice(0, 10);
  const outgoing = item => item.kind === 'debit' || item.kind === 'transferOut';
  function channelOf(item) {
    if (item.channel) return item.channel;
    const value = [item.label, item.merchant].filter(Boolean).join(' ');
    return value.match(/微信支付|支付宝|美团支付|抖音支付|云闪付|银联|财付通/)?.[0] || '';
  }
  function petSummary(items, date) {
    const stats = summarize(range(items, date));
    return { date, spent: stats.spent, count: stats.spentCount, unknown: stats.counts.unknown,
      pending: stats.counts.pending, sources: stats.provisionalCount };
  }
  function petText(summary) {
    if (!summary) return '账本尚未同步 · 点此查看';
    const base = '今日已记 ¥' + (summary.spent / 100).toFixed(2) + ' · ' + summary.count + ' 笔';
    const open = summary.pending + summary.unknown + summary.sources;
    return base + (open ? ' · ' + open + ' 笔待处理' : '');
  }
  function options(item) {
    if (item.kind === 'pending') return [];
    return outgoing(item) ? [...purchases, 'transfer', 'ignored'] : ['transfer', 'income', 'salary', 'refund', 'ignored'];
  }
  function allowed(item, code) {
    return options(item).includes(code) || (outgoing(item) && isPurchaseCode(code));
  }

  function suggest(item) {
    if (item.kind === 'pending') return { category: 'pending', reason: '通知格式待核对' };
    if (item.kind === 'refund') return { category: 'refund', reason: '退款通知' };
    // This ledger is for a payroll card. The bank direction stays unchanged.
    if (item.kind === 'transferIn') return { category: 'salary', reason: '来源待确认', provisional: true };
    if (item.kind === 'transferOut') return { category: 'transfer', reason: '转出通知' };
    if (item.kind === 'credit') {
      return /工资|薪金/.test(item.label)
        ? { category: 'salary', reason: '摘要注明工资或薪金' }
        : { category: 'income', reason: '普通入账' };
    }
    const text = [item.merchant, item.label].filter(Boolean).join(' ');
    if (/转账|转入零钱|余额宝转入|零钱充值/.test(text)) return { category: 'transfer', reason: '资金划转' };
    if (isPurchaseCode(item.merchantAmountCategory)) {
      return { ...selection(item.merchantAmountCategory), reason: '已记住同商户同金额' };
    }
    if (isPurchaseCode(item.merchantCategory)) {
      return { ...selection(item.merchantCategory), reason: '已记住该商户' };
    }
    const matches = matchText(text);
    if (!matches.length && item.title) {
      const named = matchText(item.title);
      if (named.length === 1) return { ...selection(named[0].code), reason: '根据自填名称' };
    }
    if (matches.length === 1) return { ...selection(matches[0].code), reason: '匹配「' + matches[0].match + '」' };
    return { category: 'unknown', reason: matches.length ? '多个类别匹配' : '缺少明确商户信息' };
  }

  function classify(item) {
    if (item.override && allowed(item, item.override)) return { ...selection(item.override), reason: '手动指定' };
    const auto = suggest(item);
    return { code: auto.category, ...auto };
  }

  const defaultLarge = 20000;
  function largePurchase(item, threshold = defaultLarge) {
    return threshold > 0 && item.amount >= threshold && purchases.includes(classify(item).category);
  }

  function summarize(items) {
    const totals = Object.create(null);
    const counts = Object.create(null);
    const details = Object.create(null);
    for (const key of Object.keys(labels)) totals[key] = counts[key] = 0;
    let incoming = 0, outgoingTotal = 0, spent = 0, spentCount = 0;
    let provisionalSalary = 0, provisionalCount = 0;
    for (const item of items) {
      const { category, code, provisional } = classify(item);
      counts[category]++;
      if (category === 'pending') continue;
      if (provisional) {
        provisionalSalary += item.amount;
        provisionalCount++;
      }
      if (outgoing(item)) outgoingTotal += item.amount;
      else incoming += item.amount;
      totals[category] += item.amount;
      if (purchases.includes(category)) {
        const detail = details[code] ||= { count: 0, total: 0 };
        detail.count++;
        detail.total += item.amount;
        spent += item.amount;
        spentCount++;
      }
    }
    return { totals, counts, details, spent, spentCount, incoming, outgoing: outgoingTotal, provisionalSalary, provisionalCount };
  }

  function range(items, start, end = start) {
    return items.filter(item => dateOf(item) >= start && dateOf(item) <= end);
  }

  return { labels, purchases, subcategories, display, allowed, isPurchaseCode, localTime, dateOf, outgoing,
    options, suggest, classify, summarize, range, merchantKey, applyRules, defaultLarge, largePurchase, channelOf, petSummary, petText };
})();

if (typeof module !== 'undefined') module.exports = Money;
