const numberOrNull = value => value === '' || value == null || !Number.isFinite(Number(value)) ? null : Number(value);
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '');
export const nullableMetric = numberOrNull;

export function tradeEntryDate(trade) { return trade.entryDate || trade.date || ''; }
export function tradeExitDate(trade) { return trade.exitDate || trade.date || tradeEntryDate(trade); }
export function tradeNetPnl(trade) {
  const explicit = numberOrNull(trade.netPnl);
  if (explicit != null) return explicit;
  const gross = numberOrNull(trade.grossPnl);
  if (gross != null) return gross - (numberOrNull(trade.fees) || 0);
  return numberOrNull(trade.pnl);
}
export function tradeRealizedR(trade) {
  const explicit = numberOrNull(trade.realizedR);
  if (explicit != null) return explicit;
  const risk = numberOrNull(trade.plannedRisk), pnl = tradeNetPnl(trade);
  return risk > 0 && pnl != null ? pnl / risk : null;
}
export function tradeStartMs(trade) {
  const date = tradeEntryDate(trade);
  if (!validDate(date)) return null;
  const time = /^\d{2}:\d{2}/.test(trade.entryTime || '') ? trade.entryTime.slice(0,5) : '00:00';
  return Date.parse(`${date}T${time}:00`);
}
export function tradeEndMs(trade) {
  const date = tradeExitDate(trade);
  if (!validDate(date)) return null;
  const time = /^\d{2}:\d{2}/.test(trade.exitTime || '') ? trade.exitTime.slice(0,5) : '23:59';
  return Date.parse(`${date}T${time}:00`);
}
export function tradeHoldingMinutes(trade) {
  const start = tradeStartMs(trade), end = tradeEndMs(trade);
  if (start == null || end == null || !trade.entryTime || !trade.exitTime || end < start) return null;
  return (end - start) / 60000;
}
export function normalizedTrade(trade) {
  const netPnl = tradeNetPnl(trade), fees = numberOrNull(trade.fees), grossPnl = numberOrNull(trade.grossPnl);
  return {
    ...trade,
    entryDate: tradeEntryDate(trade), exitDate: tradeExitDate(trade),
    direction: trade.direction || '', instrument: trade.instrument || '', session: trade.session || '',
    strategy: trade.strategy || '', account: trade.account || '', quantity: numberOrNull(trade.quantity),
    netPnl, pnl: netPnl, grossPnl: grossPnl ?? (netPnl == null ? null : netPnl + (fees || 0)),
    fees, realizedR: tradeRealizedR(trade), holdingMinutes: tradeHoldingMinutes(trade),
    tags: Array.isArray(trade.tags) ? trade.tags : String(trade.tags || '').split(',').map(x => x.trim()).filter(Boolean),
  };
}
export function filterTrades(trades, filters = {}) {
  const { from = '', to = '', account = '', strategy = '', session = '', instrument = '' } = filters;
  return trades.map((trade,index) => ({ ...normalizedTrade(trade), _order:index })).filter(trade => {
    const date = tradeEntryDate(trade);
    return (!from || (validDate(date) && date >= from)) && (!to || (validDate(date) && date <= to)) &&
      (!account || trade.account === account) && (!strategy || trade.strategy === strategy) &&
      (!session || trade.session === session) && (!instrument || trade.instrument === instrument);
  }).sort((a,b) => (tradeStartMs(a) ?? 0) - (tradeStartMs(b) ?? 0) || a._order - b._order);
}
export function metricValue(trade, metric = 'pnl') { return metric === 'r' ? tradeRealizedR(trade) : tradeNetPnl(trade); }

export function summarizeTrades(trades, metric = 'pnl') {
  const closed = trades.map(normalizedTrade).filter(trade => metricValue(trade,metric) != null);
  const values = closed.map(trade => metricValue(trade,metric));
  const wins = values.filter(value => value > 0), losses = values.filter(value => value < 0);
  let equity = 0, peak = 0, maxDrawdown = 0;
  const points = closed.map((trade,index) => {
    equity += values[index]; peak = Math.max(peak,equity); maxDrawdown = Math.max(maxDrawdown,peak-equity);
    return { trade, value:values[index], equity, peak, drawdown:equity-peak, index };
  });
  return {
    trades:closed.length, wins:wins.length, losses:losses.length, breakeven:values.filter(value => value === 0).length,
    net:values.reduce((sum,value)=>sum+value,0), winRate:closed.length?wins.length/closed.length:null,
    profitFactor:losses.length? wins.reduce((sum,value)=>sum+value,0)/Math.abs(losses.reduce((sum,value)=>sum+value,0)) : wins.length?Infinity:null,
    expectancy:closed.length?values.reduce((sum,value)=>sum+value,0)/closed.length:null,
    averageWin:wins.length?wins.reduce((a,b)=>a+b,0)/wins.length:null,
    averageLoss:losses.length?losses.reduce((a,b)=>a+b,0)/losses.length:null,
    maxDrawdown, currentDrawdown: points.at(-1)?.drawdown || 0, points,
  };
}

export function groupStats(trades, groupBy, metric = 'pnl') {
  const groups = new Map();
  trades.forEach(trade => {
    const value = metricValue(trade,metric);
    const key = groupBy(trade);
    if (value == null || key == null || key === '') return;
    const list = groups.get(String(key)) || []; list.push({trade,value}); groups.set(String(key),list);
  });
  return [...groups].map(([name,list]) => {
    const values = list.map(item => item.value), wins = values.filter(value => value > 0).length;
    const net = values.reduce((sum,value)=>sum+value,0);
    return { name, count:values.length, net, winRate:values.length?wins/values.length:null, expectancy:net/values.length, averageR:mean(list.map(item=>tradeRealizedR(item.trade)).filter(x=>x!=null)), trades:list.map(item=>item.trade) };
  });
}
export function mean(values) { return values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : null; }
export function median(values) { if (!values.length) return null; const sorted=[...values].sort((a,b)=>a-b); return sorted.length%2?sorted[(sorted.length-1)/2]:(sorted[sorted.length/2-1]+sorted[sorted.length/2])/2; }
export function timeWindow(time = '') { const match=/^(\d{2}):(\d{2})/.exec(time); if (!match) return null; const total=Number(match[1])*60+Number(match[2]); const start=Math.floor(total/30)*30; return `${String(Math.floor(start/60)).padStart(2,'0')}:${String(start%60).padStart(2,'0')}`; }
export function entryTimeGroup(trade) { return timeWindow(trade.entryTime); }
export function tradeDayOrder(trades) {
  const counts=new Map();
  return [...trades].filter(trade=>tradeStartMs(trade)!=null).sort((a,b)=>(tradeStartMs(a)??0)-(tradeStartMs(b)??0)).map(trade=>{
    const day=tradeEntryDate(trade), order=(counts.get(day)||0)+1; counts.set(day,order); return {...trade,dayOrder:order};
  });
}
export function streakStats(trades) {
  let currentType='',current=0,longestWin=0,longestLoss=0;
  for(const trade of trades.map(normalizedTrade).filter(item=>item.netPnl!=null)) {
    const type=trade.netPnl>0?'win':trade.netPnl<0?'loss':'flat';
    if(type!==currentType){currentType=type;current=0;} current++;
    if(type==='win')longestWin=Math.max(longestWin,current); if(type==='loss')longestLoss=Math.max(longestLoss,current);
  }
  return {longestWin,longestLoss};
}

export function drawdownEpisodes(trades, metric='pnl') {
  const summary=summarizeTrades(trades,metric), episodes=[]; let peak=0, active=null;
  for(const point of summary.points) {
    if(point.equity>=peak){ if(active){active.recoveredAt=point.trade.exitDate||point.trade.date;active.recoveryTrades=point.index-active.lowIndex;episodes.push(active);active=null;} peak=point.equity; }
    else if(!active) active={startDate:point.trade.exitDate||point.trade.date,peak,low:point.equity,amount:peak-point.equity,lowDate:point.trade.exitDate||point.trade.date,lowIndex:point.index,recoveredAt:null,recoveryTrades:null};
    else if(point.equity<active.low){active.low=point.equity;active.amount=peak-point.equity;active.lowDate=point.trade.exitDate||point.trade.date;active.lowIndex=point.index;}
  }
  if(active){active.current=true;episodes.push(active);}
  return episodes;
}

export function behaviorAfterLoss(trades, intervals=[5,15,30]) {
  const sorted=trades.map(normalizedTrade).sort((a,b)=>(tradeStartMs(a)??0)-(tradeStartMs(b)??0));
  const cuts=[...intervals].map(Number).filter(value=>value>0).sort((a,b)=>a-b), labels=cuts.map((cut,index)=>index===0?`Under ${cut} min`:`${cuts[index-1]}–${cut} min`); labels.push(`${cuts.at(-1)||30}+ min`);
  const groups=labels.map(label=>({label,trades:[]}));
  sorted.forEach((trade,index)=>{
    const start=tradeStartMs(trade), pnl=tradeNetPnl(trade); if(start==null||pnl==null)return;
    if(!trade.entryTime)return;
    let previousLoss=null;
    for(let i=index-1;i>=0;i--){const prior=sorted[i],end=tradeEndMs(prior);if(tradeNetPnl(prior)<0&&prior.exitTime&&end!=null&&end<start){previousLoss=prior;break;}}
    if(!previousLoss)return; const elapsed=(start-tradeEndMs(previousLoss))/60000;
    const bucket=cuts.findIndex(cut=>elapsed<cut); groups[bucket<0?groups.length-1:bucket].trades.push(trade);
  });
  return groups.map(group=>{
    const summary=summarizeTrades(group.trades);
    return {...summary,label:group.label,trades:group.trades,count:summary.trades};
  });
}

export function behaviorAfterOutcomeStreak(trades) {
  const sorted=trades.map(normalizedTrade).sort((a,b)=>(tradeStartMs(a)??0)-(tradeStartMs(b)??0));
  const groups=[{name:'After a win',items:[]},{name:'After one loss',items:[]},{name:'After two consecutive losses',items:[]},{name:'After three or more consecutive losses',items:[]}];
  sorted.forEach((trade,index)=>{
    const start=tradeStartMs(trade);if(start==null||!trade.entryTime||tradeNetPnl(trade)==null)return;
    const prior=sorted.slice(0,index).filter(item=>tradeEndMs(item)!=null&&tradeEndMs(item)<start&&tradeNetPnl(item)!=null).sort((a,b)=>(tradeEndMs(b)||0)-(tradeEndMs(a)||0));
    if(!prior.length)return;let losses=0;for(const item of prior){if(tradeNetPnl(item)<0)losses++;else break;}
    const latest=tradeNetPnl(prior[0]);if(latest===0)return;const indexGroup=latest>0?0:Math.min(3,Math.max(1,losses));groups[indexGroup].items.push(trade);
  });
  return groups.map(group=>{
    const summary=summarizeTrades(group.items);
    return {...summary,name:group.name,trades:group.items,count:summary.trades};
  });
}

export function sessionForEasternTime(date = new Date()) {
  const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date);
  const minutes=Number(parts.find(part=>part.type==='hour').value)*60+Number(parts.find(part=>part.type==='minute').value);
  if(minutes>=1170||minutes<90)return 'Asia'; if(minutes<450)return 'London'; if(minutes<810)return 'NY AM'; return 'NY PM';
}

export function simulateResampling(trades,{paths=1000,horizon=50,target=Infinity,floor=-Infinity,drawdownLimit=null,startingDrawdown=0,seed=369,metric='pnl'}={}) {
  const samples=trades.map(trade=>metricValue(trade,metric)).filter(value=>value!=null&&Number.isFinite(value));
  if(samples.length<20)return {sufficient:false,sampleSize:samples.length,paths:[],passProbability:null,floorProbability:null,unresolvedProbability:null};
  const seedUsed=(Number(seed)>>>0)||1;let state=seedUsed; const random=()=>{state=(1664525*state+1013904223)>>>0;return state/4294967296;};
  const results=Array.from({length:Math.max(1,Math.min(10000,Number(paths)||1000))},(_,index)=>{
    let total=0,peak=0,maxDrawdown=Math.max(0,Number(startingDrawdown)||0),first=drawdownLimit!=null&&maxDrawdown>=Number(drawdownLimit)?'floor':Number.isFinite(Number(target))&&Number(target)<=0?'target':'unresolved';const trail=[0];
    for(let step=0;step<Math.max(1,Math.min(1000,Number(horizon)||50));step++){
      if(first!=='unresolved')break;
      total+=samples[Math.floor(random()*samples.length)];const equity=total-(Number(startingDrawdown)||0);peak=Math.max(peak,equity);maxDrawdown=Math.max(maxDrawdown,peak-equity);trail.push(total);
      if(drawdownLimit!=null&&maxDrawdown>=Number(drawdownLimit)){first='floor';break;}
      if(total>=Number(target)){first='target';break;} if(total<=Number(floor)){first='floor';break;}
    }
    return {index,total,first,trail,maxDrawdown,steps:trail.length-1};
  });
  const outcomes=results.map(item=>item.total).sort((a,b)=>a-b), at=p=>outcomes[Math.max(0,Math.min(outcomes.length-1,Math.floor((outcomes.length-1)*p)))];
  const drawdowns=results.map(item=>item.maxDrawdown).sort((a,b)=>a-b);
  return {sufficient:true,sampleSize:samples.length,paths:results,passProbability:results.filter(item=>item.first==='target').length/results.length,floorProbability:results.filter(item=>item.first==='floor').length/results.length,unresolvedProbability:results.filter(item=>item.first==='unresolved').length/results.length,median:median(outcomes),p05:at(.05),p95:at(.95),medianDrawdown:median(drawdowns),p95Drawdown:drawdowns[Math.floor((drawdowns.length-1)*.95)],seed:seedUsed};
}

export function applyRuleSandbox(trades,rules={},metric='pnl') {
  const sorted=trades.map(normalizedTrade).map((trade,index)=>({...trade,_index:index})).sort((a,b)=>(tradeStartMs(a)??0)-(tradeStartMs(b)??0)||a._index-b._index);
  const dayOrders=new Map(),included=[],excluded=[];
  for(const trade of sorted){
    const day=tradeEntryDate(trade), session=trade.session||'', start=tradeStartMs(trade), key=`${day}|${session}`, reason=[];
    const needsOrder=!!(rules.maxTradesPerDay||rules.maxTradesPerSession||rules.stopDailyLoss||rules.stopDailyProfit||rules.beforeTime||rules.cooldownMinutes||rules.maxConsecutiveLosses);
    if(needsOrder&&!trade.entryTime)reason.push('entry time missing for chronological replay');
    const dayCount=dayOrders.get(day)||0, sessionCount=dayOrders.get(key)||0;
    if(rules.maxTradesPerDay&&dayCount>=Number(rules.maxTradesPerDay))reason.push('maximum daily trade count');
    if(rules.maxTradesPerSession&&sessionCount>=Number(rules.maxTradesPerSession))reason.push('maximum session trade count');
    if(rules.restrictSessions&&!rules.sessions?.includes(session))reason.push('session excluded');
    if(rules.beforeTime&&trade.entryTime&&trade.entryTime<rules.beforeTime)reason.push('before allowed time');
    if(rules.fullyQualified&&trade.qualifiedSetup!==true)reason.push('setup not marked fully qualified');
    if(rules.onlyPatterns&&!rules.patterns?.includes(trade.pattern369||''))reason.push('pattern not selected');
    let previousClosed=[];
    if(start!=null)previousClosed=included.filter(prior=>tradeEndMs(prior)!=null&&tradeEndMs(prior)<start&&tradeEntryDate(prior)===day&&metricValue(prior,metric)!=null);
    const previousLosses=previousClosed.filter(prior=>metricValue(prior,metric)<0).sort((a,b)=>(tradeEndMs(b)??0)-(tradeEndMs(a)??0));
    if(rules.cooldownMinutes&&previousLosses[0]&&start-tradeEndMs(previousLosses[0])<Number(rules.cooldownMinutes)*60000)reason.push('loss cooldown');
    if(rules.maxConsecutiveLosses){let streak=0;for(const prior of previousClosed.sort((a,b)=>(tradeEndMs(b)??0)-(tradeEndMs(a)??0))){if(metricValue(prior,metric)<0)streak++;else break;}if(streak>=Number(rules.maxConsecutiveLosses))reason.push('consecutive loss limit');}
    const priorDay=previousClosed.filter(prior=>tradeEntryDate(prior)===day).reduce((sum,prior)=>sum+metricValue(prior,metric),0);
    if(rules.stopDailyLoss&&priorDay<=-Math.abs(Number(rules.stopDailyLoss)))reason.push('daily loss stop');
    if(rules.stopDailyProfit&&priorDay>=Math.abs(Number(rules.stopDailyProfit)))reason.push('daily profit stop');
    if(reason.length)excluded.push({...trade,excludedBecause:reason});else {
      included.push(trade);
      dayOrders.set(day,dayCount+1);dayOrders.set(key,sessionCount+1);
    }
  }
  return {included,excluded,actual:summarizeTrades(sorted,metric),filtered:summarizeTrades(included,metric)};
}

export function duplicateTradeKey(trade) {
  const item=normalizedTrade(trade); return [item.account,item.instrument,item.direction,item.entryDate,item.entryTime,item.exitDate,item.exitTime,item.entryPrice,item.exitPrice,item.netPnl].map(value=>value??'').join('|');
}

export function intelligenceObservations(trades, metric='pnl', minimumSample=10) {
  const notes=[];
  const sessions=groupStats(trades,trade=>trade.session,metric).filter(group=>group.count>=minimumSample);
  if(sessions.length>=2){const best=[...sessions].sort((a,b)=>b.expectancy-a.expectancy)[0],worst=[...sessions].sort((a,b)=>a.expectancy-b.expectancy)[0];
    if(best.name!==worst.name&&best.expectancy>worst.expectancy)notes.push({id:'session-edge',title:`Higher observed expectancy in ${best.name}`,detail:`${best.name}: ${best.expectancy.toFixed(2)} per trade (n=${best.count}); ${worst.name}: ${worst.expectancy.toFixed(2)} (n=${worst.count}). Descriptive comparison only.`,sample:best.count+worst.count,tradeIds:[...best.trades,...worst.trades].map(trade=>trade.id).filter(Boolean)});}
  const timed=trades.map(normalizedTrade).filter(trade=>trade.netPnl!=null&&trade.holdingMinutes!=null);
  const winners=timed.filter(trade=>trade.netPnl>0),losers=timed.filter(trade=>trade.netPnl<0);
  if(winners.length>=minimumSample&&losers.length>=minimumSample){const winMedian=median(winners.map(trade=>trade.holdingMinutes)),lossMedian=median(losers.map(trade=>trade.holdingMinutes));
    if(lossMedian>winMedian*1.25)notes.push({id:'holding-losses',title:'Losing trades have a longer median hold',detail:`Losing trades: ${lossMedian.toFixed(0)} minutes (n=${losers.length}); winners: ${winMedian.toFixed(0)} minutes (n=${winners.length}).`,sample:winners.length+losers.length,tradeIds:[...losers,...winners].map(trade=>trade.id).filter(Boolean)});}
  const ordered=tradeDayOrder(trades),orders=groupStats(ordered,trade=>trade.dayOrder,metric).filter(group=>group.count>=minimumSample);
  if(orders.length>=2){const first=orders.find(group=>group.name==='1'),later=orders.filter(group=>Number(group.name)>=3);const rest=later.sort((a,b)=>a.expectancy-b.expectancy)[0];
    if(first&&rest&&first.expectancy>rest.expectancy)notes.push({id:'trade-frequency',title:'Observed results soften after more trades',detail:`First trade expectancy ${first.expectancy.toFixed(2)} (n=${first.count}); trade order ${rest.name} expectancy ${rest.expectancy.toFixed(2)} (n=${rest.count}).`,sample:first.count+rest.count,tradeIds:[...first.trades,...rest.trades].map(trade=>trade.id).filter(Boolean)});}
  const rules=groupStats(trades,trade=>trade.ruleStatus,metric).filter(group=>['respected','broken'].includes(group.name)&&group.count>=minimumSample);
  const respected=rules.find(group=>group.name==='respected'),broken=rules.find(group=>group.name==='broken');
  if(respected&&broken&&respected.expectancy>broken.expectancy)notes.push({id:'rule-adherence',title:'Journaled rule adherence aligns with stronger results',detail:`Respected: ${respected.expectancy.toFixed(2)} per trade (n=${respected.count}); broken: ${broken.expectancy.toFixed(2)} (n=${broken.count}). This association does not establish causation.`,sample:respected.count+broken.count,tradeIds:[...respected.trades,...broken.trades].map(trade=>trade.id).filter(Boolean)});
  return notes;
}

export function buildTradeRecord(data, existing = {}, id = existing.id, picture = existing.picture || '') {
  const entryDate=data.entryDate||data.date||existing.entryDate||existing.date||'';
  const exitDate=data.exitDate||entryDate;
  const grossPnl=numberOrNull(data.grossPnl), fees=numberOrNull(data.fees);
  const explicitNet=numberOrNull(data.netPnl);
  const legacyNet=numberOrNull(data.pnl);
  const netPnl=explicitNet ?? (grossPnl==null ? legacyNet : grossPnl-(fees||0));
  const plannedRisk=numberOrNull(data.plannedRisk);
  const explicitR=numberOrNull(data.realizedR);
  const realizedR=explicitR ?? (plannedRisk>0&&netPnl!=null?netPnl/plannedRisk:null);
  const checklist={};
  for(const key of ['sweep','stacking','ssmt','trueOpens','bias','dol']) {
    if(data[`checklist_${key}`]) checklist[key]=data[`checklist_${key}`];
  }
  return {
    ...existing,...data,id:id||existing.id||crypto.randomUUID(),date:entryDate,entryDate,exitDate,
    entryTime:data.entryTime||'',exitTime:data.exitTime||'',instrument:data.instrument||'',direction:data.direction||'',
    quantity:numberOrNull(data.quantity),plannedStop:numberOrNull(data.plannedStop),plannedTarget:numberOrNull(data.plannedTarget),plannedRisk,
    grossPnl,fees,netPnl,pnl:netPnl,realizedR,checklist,qualifiedSetup:data.qualifiedSetup==='on'||data.qualifiedSetup===true,
    tags:data.tags||'',emotion:data.emotion||'',mistakes:data.mistakes||'',picture,recordedAt:existing.recordedAt||new Date().toISOString(),
  };
}
