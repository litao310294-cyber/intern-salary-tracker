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
      ['water', '饮料酒水', /饮料|矿泉水|汽水|啤酒|果汁|可乐/],
      ['fruit', '水果', /水果|果切|鲜果|苹果店|西瓜/],
      ['snack', '小吃甜点', /甜品|甜点|夜宵|小吃|烘焙|蛋糕/],
      ['dining', '餐厅快餐', /餐厅|饭店|饭馆|快餐|面馆|面食|包子|烧烤|麻辣烫|火锅|肯德基|麦当劳/]
    ], /餐饮/],
    transport: ['交通出行', [
      ['metro', '地铁', /地铁|轨道交通/], ['bus', '公交', /公交/],
      ['ride', '打车', /出租车|出租汽车|滴滴出行|网约车|网约汽车|顺风车|打车|曹操出行|T3出行/i],
      ['bike', '骑行', /共享单车|(?:哈[啰罗囉]|美团|青桔|hellobike).{0,8}(?:骑行|单车|助力车|骑车)|青桔单车|单车月卡|骑行卡/i], ['rail', '火车高铁', /铁路客票|(?:^|[^0-9])12306(?![0-9])|高铁票|火车票|铁路电子客票/],
      ['toll', '通行费', /通行费|高速公路|ETC扣费/i], ['parking', '停车费', /停车费|停车场/],
      ['transit', '乘车码公交卡', /乘车码|乘车费|公交一卡通|交通联合|天津通卡|天津城市一卡通|银联乘车/]
    ], /公共交通|哈[啰罗囉](?:出行|平台|支付|服务|$|[\s-])|hellobike/i],
    shopping: ['购物日用', [
      ['necessities', '日用品', /日用品|杂货铺|纸巾|洗衣液|洗发水|沐浴露|肥皂|洗洁精/],
      ['laundry', '洗衣洗鞋', /洗衣|洗鞋|干洗|自助洗衣|洗护|laundry/i],
      ['fresh', '生鲜菜场', /生鲜|菜市场|买菜|蔬菜|水果店|果蔬|农贸市场/],
      ['market', '超市便利店', /超市|便利店|罗森|全家|7-11|711|好想来|零食很忙/],
      ['online', '网购电商', /淘宝|拼多多|京东(?!商城)|天猫(?!超市)|得物|唯品会|闲鱼/],
      ['clothes', '服饰鞋包', /服饰|服装|鞋店|优衣库|ZARA|HM|内衣|外套|运动鞋/i],
      ['beauty', '洗护美妆', /美妆|化妆品|护肤|洗面奶|牙膏|牙刷|防晒/],
      ['haircut', '理发造型', /理发|美发|剪发|造型|理发店|快剪/],
      ['digital', '数码家电', /数码|家电|电器城|手机维修|电脑维修|小米之家|苹果专卖|充电线|耳机|手机壳/],
      ['mall', '百货商场', /百货|商场|京东商城|天猫超市/]
    ]],
    living: ['居住生活', [
      ['rent', '房租', /房租|租房|公寓租金/], ['water', '水费', /水费/],
      ['power', '电费', /电费/], ['gas', '燃气费', /燃气费|天然气费/],
      ['phone', '话费宽带', /宽带费|话费|中国移动|中国联通|中国电信/],
      ['property', '物业费', /物业费/], ['home', '家居用品', /家具|家居|四件套|收纳|灯具/],
      ['clean', '家政保洁', /家政|保洁|搬家费/],
      ['repair', '维修开锁', /维修|开锁|管道疏通|房屋维修/],
      ['dorm', '寝室校园', /校园卡|校园水电|寝室电费|宿舍/],
      ['service', '生活服务', /生活服务|配钥匙|寄修|证件照/]
    ]],
    health: ['医疗健康', [
      ['hospital', '看病挂号', /(?<!宠物)医院|门诊|挂号费|诊所/],
      ['dental', '牙科口腔', /牙科|口腔|洗牙|补牙/],
      ['medicine', '药品', /药房|药店|大药堂/], ['exam', '体检', /体检/],
      ['glasses', '配镜护眼', /眼镜|配镜|隐形眼镜|眼药水/],
      ['insurance', '医保保险', /医保|保险费|重疾险|百万医疗/],
      ['sport', '运动健身', /健身|游泳馆|羽毛球|篮球馆|瑜伽|体育馆|运动场/]
    ], /医疗/],
    learning: ['学习办公', [
      ['books', '书籍教材', /书店|图书|教材/], ['class', '课程培训', /学费|课程费|培训费|教育培训/],
      ['exam', '考试考证', /考试费|报名费/],
      ['print', '打印复印', /打印店|复印店|打印|复印/],
      ['cert', '证书资料', /资料|讲义|网课|真题|查重/],
      ['software', '办公软件', /Notion|Office|WPS|Typora|Obsidian|PDF/i],
      ['office', '文具办公', /文具|办公用品|笔|笔记本/]
    ]],
    fun: ['休闲娱乐', [
      ['game', '游戏充值', /游戏充值|游戏点卡|游戏道具|点券|王者荣耀|原神充值|Steam游戏|腾讯游戏|网游充值/i],
      ['film', '电影演出', /电影票|电影院|影城|剧场|演唱会/],
      ['party', '聚会玩乐', /剧本杀|密室逃脱|KTV|网咖|网吧|游乐园|台球|桌游|酒吧/i],
      ['photo', '拍照修图', /拍照|修图|写真|约拍|冲洗照片/],
      ['blindbox', '潮玩盲盒', /盲盒|手办|泡泡玛特|扭蛋|乐高/],
      ['stream', '直播打赏', /直播打赏|抖币充值/], ['hobby', '兴趣爱好']
    ]],
    subscription: ['会员订阅', [
      ['media', '影音会员', /视频会员|爱奇艺会员|腾讯视频VIP|B站大会员|优酷/i],
      ['music_vip', '音乐VIP', /音乐会员|QQ音乐|网易云|Spotify/i],
      ['cloud', '网盘存储', /云盘会员|百度网盘|阿里云盘|夸克网盘|iCloud\+/i],
      ['reading', '读书会员', /微信读书|得到|知乎盐选|樊登/],
      ['software', '软件云服务', /软件订阅|云服务费/],
      ['renew', '自动续费', /自动续费|自动续订|连续包[月季年]|会员续费/], ['other', '其他订阅', /会员订阅|订阅费/]
    ]],
    ai: ['AI 消费', [
      ['api', 'API 中转', /API|中转站|OpenAI|Anthropic|DeepSeek|硅基流动|SiliconFlow|Token/i],
      ['sub', 'AI 会员', /ChatGPT|Claude|Gemini|Cursor|Copilot|Midjourney|Perplexity/i],
      ['gpu', '算力服务器', /AutoDL|腾讯云|阿里云|算力|GPU/i],
      ['tool', '效率插件'], ['other', '其他 AI']
    ], /\bAI\b|大模型|人工智能/i],
    social: ['人情往来', [
      ['gift', '礼物鲜花', /礼品店|鲜花店|花店|礼物/], ['occasion', '红包随礼', /礼金|随礼|份子钱|发红包/],
      ['family', '孝亲家用'], ['treat', '请客聚餐'], ['date', '约会聚餐']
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
      ['express', '快递邮寄', /快递费|邮寄费|顺丰速运|菜鸟驿站|丰巢/], ['fee', '手续费', /手续费/],
      ['fine', '罚款赔付', /罚款|违约金|赔付/], ['lost', '意外损耗'],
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
      if(key==='transport' && /12306|哈[啰罗囉]|hellobike/i.test(text) && /退款|充值|押金|提现|保险|餐饮|订餐|外卖|酒店|便利店/.test(text)) continue;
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

  function travel(item) {
    if (item.kind !== 'debit' || item.skipLearning || item.parts || item.to || item.pair || item.original) return;
    const text=[item.merchant,item.label,item.product,item.supplement,item.title].filter(Boolean).join(' ').normalize('NFKC');
    if(!text || /退款|转账|充值|押金|提现|保险|餐饮|订餐|外卖|酒店|便利店/.test(text)) return;
    const hits=matchText(text);
    if(hits.length!==1 || hits[0].category!=='transport') return;
    const hit=hits[0];
    if(!/12306|铁路客票|铁路电子客票|火车票|高铁票|哈[啰罗囉]|单车|骑行|hellobike|顺风车|滴滴出行|曹操出行|T3出行|网约车|打车/i.test(text)) return;
    return { ...selection(hit.code), reason:'出行关键词 · '+hit.match };
  }
  function suggest(item) {
    if (item.kind === 'pending') return { category: 'pending', reason: '通知格式待核对' };
    if (item.kind === 'refund') return { category: 'refund', reason: '退款通知' };
    // This ledger is for a payroll card. The bank direction stays unchanged.
    if (item.kind === 'transferIn') return { category: 'salary', reason: '来源待确认', provisional: true };
    if (item.kind === 'transferOut') return { category: 'transfer', reason: '转出通知' };
    if (item.kind === 'credit') {
      if (/零钱通提现|零钱通转出|微信零钱提现|余额宝转出|余额宝提现|理财赎回|转入零钱|余额宝转入|零钱充值/.test(item.label)) {
        return { category: 'transfer', reason: '资金划转' };
      }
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
    const trip=travel(item);
    if(trip) return trip;
    const matches = matchText(text);
    if (!matches.length && item.title) {
      const named = matchText(item.title);
      if (named.length === 1) return { ...selection(named[0].code), reason: '根据自填名称' };
    }
    if (matches.length === 1) return { ...selection(matches[0].code), reason: '匹配「' + matches[0].match + '」' };
    return { category: 'unknown', reason: matches.length ? '多个类别匹配' : '缺少明确商户信息' };
  }

  function classify(item) {
    if ((!item.override || item.override === 'unknown') && item.kind === 'debit' && !item.parts) {
      if (item.categoryReview) return { ...selection('unknown'), reason: item.categoryReview };
      if (item.learned && isPurchaseCode(item.learned.code))
        return { ...selection(item.learned.code), reason: item.learned.reason };
      if (item.override==='unknown' && !item.skipLearning) {
        const trip=travel(item);
        if(trip) return trip;
      }
    }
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
    const income = totals.salary + totals.income;
    const netSpent = spent - totals.refund;
    return { income, netSpent, totals, counts, details, spent, spentCount, incoming, outgoing: outgoingTotal, provisionalSalary, provisionalCount };
  }

  function range(items, start, end = start) {
    return items.filter(item => dateOf(item) >= start && dateOf(item) <= end);
  }

  function toCents(yuan) {
    const n = Number(yuan);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
  }

  function budgetLevel(pct) {
    if (pct > 100) return 'over';
    if (pct >= 80) return 'warn';
    return 'ok';
  }

  function budgetReport(stats, { monthlyBudget = 0, categoryBudgets = {} } = {}) {
    const totalLimit = toCents(monthlyBudget);
    const totalSpent = stats?.spent || 0;
    const total = totalLimit > 0 ? {
      limit: totalLimit,
      spent: totalSpent,
      remaining: totalLimit - totalSpent,
      pct: Math.round((totalSpent / totalLimit) * 1000) / 10,
      level: budgetLevel((totalSpent / totalLimit) * 100)
    } : null;

    const categories = [];
    if (categoryBudgets && typeof categoryBudgets === 'object') {
      for (const key of purchases) {
        if (key === 'unknown') continue;
        const limit = toCents(categoryBudgets[key]);
        if (limit <= 0) continue;
        const spent = stats?.totals?.[key] || 0;
        const pctRaw = (spent / limit) * 100;
        categories.push({
          key,
          label: labels[key],
          limit,
          spent,
          remaining: limit - spent,
          pct: Math.round(pctRaw * 10) / 10,
          level: budgetLevel(pctRaw)
        });
      }
    }
    categories.sort((a, b) => b.pct - a.pct || b.spent - a.spent);
    const items = total ? [total, ...categories] : categories;
    return {
      total,
      categories,
      warnCount: items.filter(x => x.level === 'warn').length,
      overCount: items.filter(x => x.level === 'over').length
    };
  }

  function shiftMonthKey(monthKey, delta) {
    const [y, m] = monthKey.split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }

  function monthlyTrend(items, count = 6, endMonth = null) {
    const end = /^\d{4}-\d{2}$/.test(String(endMonth || ''))
      ? endMonth
      : localTime(Date.now()).slice(0, 7);
    const bucket = Object.create(null);
    for (const item of items || []) {
      const m = dateOf(item).slice(0, 7);
      if (!bucket[m]) bucket[m] = [];
      bucket[m].push(item);
    }
    const months = [];
    let maxFlow = 0, totalIncoming = 0, totalSpent = 0;
    for (let i = count - 1; i >= 0; i--) {
      const month = shiftMonthKey(end, -i);
      const list = bucket[month] || [];
      const raw = summarize(list);
      const stats = { ...raw, incoming: raw.income, spent: raw.netSpent };
      const net = stats.incoming - stats.spent;
      const savingsRate = stats.incoming > 0 ? Math.round((net / stats.incoming) * 1000) / 10 : null;
      if (stats.incoming > maxFlow) maxFlow = stats.incoming;
      if (stats.spent > maxFlow) maxFlow = stats.spent;
      totalIncoming += stats.incoming;
      totalSpent += stats.spent;
      months.push({
        month,
        label: Number(month.slice(5, 7)) + '月',
        incoming: stats.incoming,
        spent: stats.spent,
        net,
        savingsRate,
        count: list.length,
        hasData: list.length > 0
      });
    }
    const totalNet = totalIncoming - totalSpent;
    return {
      months,
      maxFlow,
      totalIncoming,
      totalSpent,
      totalNet,
      avgSavingsRate: totalIncoming > 0 ? Math.round((totalNet / totalIncoming) * 1000) / 10 : null
    };
  }

  function cardOverview(items) {
    const map = new Map();
    for (const item of items || []) {
      if (!/^\d{4}$/.test(String(item.tail || '')) || item.balance == null) continue;
      const prev = map.get(item.tail);
      if (!prev || (item.received || 0) >= (prev.received || 0)) {
        map.set(item.tail, { tail: item.tail, balance: item.balance, received: item.received || 0 });
      }
    }
    const cards = [...map.values()].sort((a, b) => a.tail.localeCompare(b.tail));
    const totalBalance = cards.reduce((acc, c) => acc + c.balance, 0);
    return { cards, totalBalance, hasBalance: cards.length > 0 };
  }

  function goalSummary({ mode = 'net', target = 5000, title = '攒钱小目标', entries = [], cycleStart = '', cycleEnd = '', latestBalance = null, earnedGross = 0 } = {}) {
    const safeMode = ['net', 'balance', 'earned'].includes(mode) ? mode : 'net';
    const goalTarget = Math.max(1, Number(target) || 5000);
    let saved = null;
    let ready = true;
    let modeLabel = '银行净攒';
    let hint = '按本期/本月银行收入减实际消费';
    if (safeMode === 'net') {
      if (cycleStart && cycleEnd && entries.length) {
        const stats = summarize(range(entries, cycleStart, cycleEnd));
        saved = (stats.income - stats.netSpent) / 100;
      } else if (entries.length) {
        const stats = summarize(entries);
        saved = (stats.income - stats.netSpent) / 100;
      } else {
        ready = false;
      }
    } else if (safeMode === 'balance') {
      modeLabel = '卡余额';
      hint = '按最近含余额银行通知';
      if (latestBalance != null) saved = latestBalance / 100;
      else ready = false;
    } else {
      modeLabel = '考勤应发';
      hint = '按当前周期考勤应发工资';
      saved = Number(earnedGross) || 0;
    }
    const pct = ready && saved != null ? Math.min(100, Math.max(0, (saved / goalTarget) * 100)) : 0;
    const rawPct = ready && saved != null ? Math.round((saved / goalTarget) * 1000) / 10 : 0;
    const defaultTitle = safeMode === 'balance' ? '银行卡余额目标' : safeMode === 'earned' ? '本期应发目标' : '净储蓄目标';
    return {
      mode: safeMode,
      modeLabel,
      hint,
      title: !title || title === '攒钱小目标' ? defaultTitle : title,
      saved,
      target: goalTarget,
      pct,
      rawPct,
      ready
    };
  }

  function proactiveAlerts({ entries = [], settings = {}, largeLimit = defaultLarge, nowMs = Date.now(), workInfo = null } = {}) {
    if (settings.proactivePetEnabled === false) return [];
    const alerts = [];
    const fmt = cents => '¥' + (Math.abs(cents) / 100).toFixed(cents % 100 === 0 ? 0 : 2);
    const todayKey = localTime(nowMs).slice(0, 10);
    const monthStart = todayKey.slice(0, 8) + '01';
    const monthStats = summarize(range(entries, monthStart, todayKey));
    const report = budgetReport(monthStats, settings);

    if (report.total?.level === 'over') {
      alerts.push({ kind: 'budget-over', level: 'danger', target: 'budget',
        text: `本月总预算已超支 ${fmt(report.total.remaining)}，悠着点花呀` });
    }
    for (const c of report.categories) {
      if (c.level === 'over') {
        alerts.push({ kind: 'cat-over', level: 'danger', target: 'budget',
          text: `「${c.label}」超预算 ${fmt(c.remaining)}（${Math.round(c.pct)}%）` });
      }
    }
    if (report.total?.level === 'warn') {
      alerts.push({ kind: 'budget-warn', level: 'warn', target: 'budget',
        text: `本月预算已用 ${Math.round(report.total.pct)}%，剩 ${fmt(report.total.remaining)}` });
    }
    for (const c of report.categories) {
      if (c.level === 'warn') {
        alerts.push({ kind: 'cat-warn', level: 'warn', target: 'budget',
          text: `「${c.label}」预算已用 ${Math.round(c.pct)}%，剩 ${fmt(c.remaining)}` });
      }
    }

    const todayItems = range(entries, todayKey);
    const largeToday = todayItems.filter(item => largePurchase(item, largeLimit));
    if (largeToday.length) {
      const top = largeToday.reduce((a, b) => b.amount > a.amount ? b : a);
      alerts.push({ kind: 'large', level: 'warn', target: 'ledger',
        text: `今日有${largeToday.length > 1 ? largeToday.length + ' 笔大额' : '笔大额'}消费（最高 ${fmt(top.amount)}），记得核对` });
    }

    const payday = Number(settings.payday);
    if (payday >= 1 && payday <= 28) {
      const [y, m, d] = todayKey.split('-').map(Number);
      let diff = payday - d;
      if (diff < 0) {
        const nextMonthDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
        diff = nextMonthDays - d + payday;
      }
      if (diff === 0) {
        alerts.push({ kind: 'payday', level: 'good', target: 'payroll',
          text: '今天发薪日 🎉 记得去收入簿核对工资到账呀' });
      } else if (diff >= 1 && diff <= 3) {
        alerts.push({ kind: 'payday-soon', level: 'good', target: 'payroll',
          text: `还有 ${diff} 天发薪日，再坚持一下 ✨` });
      }
    }

    if (workInfo?.hasPunch && workInfo.minsLeft > 0 && workInfo.minsLeft <= 30) {
      alerts.push({ kind: 'offwork', level: 'good', target: 'punch',
        text: `距下班只剩 ${Math.ceil(workInfo.minsLeft)} 分钟，准备收拾啦 ✨` });
    }

    const open = monthStats.counts.pending + monthStats.counts.unknown + monthStats.provisionalCount;
    if (open > 0) {
      alerts.push({ kind: 'pending', level: 'info', target: 'ledger',
        text: `本月有 ${open} 笔流水待分类/待确认，点我去账本` });
    }

    return alerts.slice(0, 5);
  }

  return { labels, purchases, subcategories, display, allowed, isPurchaseCode, localTime, dateOf, outgoing,
    options, suggest, classify, summarize, range, merchantKey, applyRules, defaultLarge, largePurchase,
    channelOf, petSummary, petText, budgetReport, monthlyTrend, cardOverview, goalSummary, proactiveAlerts };
})();

if (typeof module !== 'undefined') module.exports = Money;
