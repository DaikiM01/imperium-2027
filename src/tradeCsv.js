import { duplicateTradeKey } from './tradingAnalytics.js';

export function parseCsv(text='') {
  const rows=[]; let row=[], cell='', quoted=false;
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(quoted){if(char==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(char==='"')quoted=false;else cell+=char;}
    else if(char==='"')quoted=true;
    else if(char===','){row.push(cell);cell='';}
    else if(char==='\n'||char==='\r') {if(char==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(value=>value.trim()))rows.push(row);row=[];cell='';}
    else cell+=char;
  }
  row.push(cell);if(row.some(value=>value.trim()))rows.push(row);
  if(!rows.length)return {headers:[],rows:[]};
  const headers=rows[0].map((header,index)=>header.trim()||`Column ${index+1}`);
  return {headers,rows:rows.slice(1).map(values=>Object.fromEntries(headers.map((header,index)=>[header,values[index]??''])))};
}

const aliases={
  date:['date','trade date','entry date','open date'], entryTime:['entry time','open time','time'], exitDate:['exit date','close date'], exitTime:['exit time','close time'],
  title:['title','trade','name','symbol'], account:['account','account name'], instrument:['instrument','symbol','ticker','contract'], direction:['direction','side','long short'],
  entryPrice:['entry price','open price'], exitPrice:['exit price','close price'], quantity:['quantity','qty','contracts','size'],
  plannedRisk:['planned risk','risk','risk amount'], grossPnl:['gross pnl','gross p&l','gross profit'], fees:['fees','commission','costs'], netPnl:['net pnl','net p&l','profit','pnl','p&l','realized pnl'], realizedR:['realized r','r multiple','r-multiple'],
  strategy:['strategy'], session:['session'], tags:['tags','labels'],
};
export const csvTradeFields=Object.keys(aliases);
export function suggestedCsvMapping(headers=[]) {
  return Object.fromEntries(csvTradeFields.map(field=>{
    const found=headers.find(header=>aliases[field].includes(header.toLowerCase().trim())); return [field,found||''];
  }));
}
export function mapCsvTrades(rows=[],mapping={},existing=[],buildTrade) {
  const seen=new Set(existing.map(duplicateTradeKey)); const added=[],duplicates=[];
  for(const row of rows){
    const data=Object.fromEntries(csvTradeFields.map(field=>[field,mapping[field]?row[mapping[field]]??'':'']));
    const record=buildTrade(data,{},undefined,'');
    const identifiable=!!(record.entryDate||record.instrument||record.title||record.netPnl!=null);
    const key=duplicateTradeKey(record);
    if(identifiable&&seen.has(key)){duplicates.push(record);continue;}
    if(identifiable)seen.add(key);
    added.push(record);
  }
  return {added,duplicates};
}
