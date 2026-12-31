import test from 'node:test';
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

let vite,Behavior,performanceViewNames,renderPerformanceSection,DisciplineEmblem,CommandDashboard,PayoutLedger;
before(async()=>{
  vite=await createServer({root:process.cwd(),configFile:false,plugins:[react()],server:{middlewareMode:true,hmr:false},appType:'custom',logLevel:'error'});
  ({Behavior,performanceViewNames,renderPerformanceSection}=await vite.ssrLoadModule('/src/PerformanceExplorer.jsx'));
  ({DisciplineEmblem,CommandDashboard}=await vite.ssrLoadModule('/src/CommandDashboard.jsx'));
  ({PayoutLedger}=await vite.ssrLoadModule('/src/PayoutLedger.jsx'));
});
after(async()=>{await vite?.close();});

const baseProps={
  trades:[],metric:'pnl',account:'',rules:{},settings:{},planner:{},research:[],filters:{},patternList:[],
  open:()=>{},go:()=>{},saveRules:()=>{},saveSettings:()=>{},setLowPower:()=>{},
};
const completeTrades=[
  {id:'trade-a',title:'Morning setup',entryDate:'2027-01-04',entryTime:'09:00',exitDate:'2027-01-04',exitTime:'09:08',instrument:'NQ',direction:'Long',session:'NY AM',strategy:'Infinite Sequence',quantity:1,plannedRisk:20,netPnl:-20,realizedR:-1,ruleStatus:'respected',checklist:{sweep:'followed'}},
  {id:'trade-b',title:'Second setup',entryDate:'2027-01-04',entryTime:'09:18',exitDate:'2027-01-04',exitTime:'09:30',instrument:'NQ',direction:'Long',session:'NY AM',strategy:'Infinite Sequence',quantity:2,plannedRisk:20,netPnl:60,realizedR:3,ruleStatus:'broken',checklist:{sweep:'skipped'}},
];

test('every Performance Explorer tab resolves to a renderable module',()=>{
  for(const section of performanceViewNames){
    const node=renderPerformanceSection(section,baseProps);
    assert.ok(node,`${section} did not resolve a module`);
    assert.doesNotThrow(()=>renderToStaticMarkup(node),`${section} crashed while rendering with no trades`);
  }
});

test('Behaviour renders an explicit empty state with no records',()=>{
  const html=renderToStaticMarkup(React.createElement(Behavior,baseProps));
  assert.match(html,/Does waiting after a loss help\?/);
  assert.match(html,/No days have a selected trade and later completed trades/);
  assert.doesNotMatch(html,/NaN|Infinity/);
});

test('Behaviour renders incomplete and complete journal records without invalid chart values',()=>{
  const incomplete=[{id:'open-trade',entryDate:'2027-01-04',instrument:'NQ',quantity:'',plannedRisk:'',netPnl:null},{id:'missing-date',entryTime:'not-a-time',exitTime:'',pnl:-5}];
  for(const trades of [incomplete,completeTrades]){
    const html=renderToStaticMarkup(React.createElement(Behavior,{...baseProps,trades}));
    assert.match(html,/BEHAVIOUR · AFTER A LOSS/);
    assert.doesNotMatch(html,/NaN|Infinity/);
  }
  const complete=renderToStaticMarkup(React.createElement(Behavior,{...baseProps,trades:completeTrades}));
  assert.match(complete,/trade-a|Morning setup/);
  assert.match(complete,/Second setup|trade-b/);
});

test('Tags exposes personal rename, category, assignment, and safe archive controls with legacy string tags',()=>{
  const trades=[{id:'t1',title:'Sweep entry',tags:'FOMO, News',netPnl:20},{id:'t2',title:'Breakout',tags:['News'],netPnl:-10}];
  const html=renderToStaticMarkup(renderPerformanceSection('Tags',{...baseProps,trades,allTrades:trades,settings:{customTags:['FOMO']}}));
  for(const phrase of ['TAG MANAGEMENT','Rename tag','Tag category','Trade assignments','Save assignments','Archive tag','Archiving removes the tag from future suggestions']) assert.ok(html.includes(phrase),`Tag manager missing ${phrase}`);
  assert.match(html,/FOMO/);
});

test('Strategies exposes editable personal profile management without requiring demo trades',()=>{
  const html=renderToStaticMarkup(renderPerformanceSection('Strategies',{...baseProps,settings:{strategyProfiles:[{id:'user-sequence',name:'Personal sequence',notes:'Initial notes'}]}}));
  assert.match(html,/Manage selected personal strategy/);
  assert.match(html,/Strategy name/);
  assert.match(html,/Remove definition/);
});


test('mobile command center renders the matching Wolf and Phoenix emblems with actual scheduled habits',()=>{
  const wolf=renderToStaticMarkup(React.createElement(DisciplineEmblem,{theme:'chosen'}));
  const phoenix=renderToStaticMarkup(React.createElement(DisciplineEmblem,{theme:'phoenix'}));
  assert.match(wolf,/Chosen One wolf emblem/);
  assert.match(phoenix,/Phoenix discipline emblem/);
  const model={goals:{},trades:[],history:{},habitValues:{},habits:[{id:'read',label:'Read',trackingType:'duration',target:20,unit:'minutes',frequency:'daily'}]};
  const html=renderToStaticMarkup(React.createElement(CommandDashboard,{model,go:()=>{},open:()=>{},personal:{theme:'chosen',timeFormat:'12h',name:'Honored One'}}));
  assert.match(html,/Good (morning|afternoon|evening|night), Honored One\./);
  assert.doesNotMatch(html,/Welcome back, Master\./);
  assert.match(html,/Read progress/);
  assert.match(html,/type=\"number\"/);
  assert.match(html,/0% of today/);
});

test('Payout Ledger and Prop Firms share a single total including preserved legacy records',()=>{
  const planner={accounts:['Lucid Funded'],payouts:[{id:'old-planner-payout',account:'Lucid Funded',amount:3000,date:'2027-01-10'}]};
  const settings={propEvents:[{id:'old-event',firm:'Lucid',account:'Funded B',opened:'2027-01-12',payout:1500,evaluationFee:100,activationFee:200}]};
  const ledgerHtml=renderToStaticMarkup(React.createElement(PayoutLedger,{value:planner,legacyEvents:settings.propEvents,update:()=>{}}));
  const propHtml=renderToStaticMarkup(renderPerformanceSection('Prop Firms',{...baseProps,planner,settings}));
  assert.match(ledgerHtml,/Lucid/);
  assert.match(ledgerHtml,/Edit Lucid name/);
  assert.match(ledgerHtml,/4,500/);
  assert.match(ledgerHtml,/All transaction history/);
  assert.match(ledgerHtml,/Payout/);
  assert.match(ledgerHtml,/Expense/);
  assert.match(propHtml,/4,200/);
  assert.doesNotMatch(propHtml,/NaN|Infinity/);
});
