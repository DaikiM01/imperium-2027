import React from 'react';
import { ArrowUpRight, Activity, Crosshair, Check, CircleDollarSign, Landmark, GraduationCap, ChartNoAxesCombined, Flame, Layers3, Compass, Target } from 'lucide-react';
import { pillars, quotes, dayKey, streak, goalProgress, formatMoney } from './data';
import { pillarIcons } from './Views';
import { PhoenixMark } from './PersonalExperience';
import { themes } from './personalization';

const point = (radius, angle) => {
  const a = (angle - 90) * Math.PI / 180;
  return [160 + radius * Math.cos(a), 160 + radius * Math.sin(a)];
};

export function CommandRadar({ complete = 0, total = 0, theme = 'chosen' }) {
  const fraction = total ? complete / total : 0;
  return <div className="command-radar" aria-label={complete + ' of ' + total + ' habits completed today'}>
    <svg viewBox="0 0 320 320" aria-hidden="true">
      <defs>
        <radialGradient id="radar-glow"><stop stopColor="#c5a059" stopOpacity=".12"/><stop offset="1" stopColor="#c5a059" stopOpacity="0"/></radialGradient>
        <linearGradient id="radar-gold" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#f0d699"/><stop offset=".5" stopColor="#b48b43"/><stop offset="1" stopColor="#6b4d23"/></linearGradient>
      </defs>
      <circle cx="160" cy="160" r="156" fill="url(#radar-glow)"/>
      <g stroke="#c5a059" fill="none">
        {[151, 139, 119, 98, 80].map((r, i) => <circle key={r} cx="160" cy="160" r={r} strokeOpacity={[.24,.35,.18,.24,.16][i]} strokeWidth=".8"/>)}
        {Array.from({length: 120}, (_, i) => {
          const a = i * 3, [x1,y1] = point(i % 5 === 0 ? 137 : 143, a), [x2,y2] = point(149,a);
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} strokeOpacity={i % 5 === 0 ? .8 : .32} strokeWidth={i % 5 === 0 ? 1.4 : .7}/>;
        })}
        <circle className="radar-segments" cx="160" cy="160" r="126" strokeWidth="4" strokeDasharray="45 19 12 19 45 19 12 19" strokeOpacity=".7" transform="rotate(-90 160 160)"/>
        <circle cx="160" cy="160" r="107" strokeWidth="2" strokeDasharray="2 6" strokeOpacity=".38"/>
        {fraction > 0 && <circle cx="160" cy="160" r="98" stroke="url(#radar-gold)" strokeWidth="3" strokeDasharray={fraction * 616 + ' 616'} transform="rotate(-90 160 160)"/>}
        {[0,90,180,270].map(a => {const [x1,y1] = point(154,a), [x2,y2] = point(160,a); return <line key={a} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#d6b36e" strokeWidth="2"/>;})}
      </g>
      <path d="M42 64 A151 151 0 0 1 92 25 M238 290 A151 151 0 0 0 281 250" fill="none" stroke="#a52d42" strokeWidth="3"/>
      {theme !== 'phoenix' && <g transform="translate(130 101)" stroke="#c5a059" strokeWidth="1.7" fill="none" strokeLinejoin="round">
        <path d="M4 2 23 15 30 12 37 15 56 2 51 29 43 41 30 53 17 41 9 29Z M4 2 17 26 30 33 43 26 56 2 M17 26 15 34 30 44 45 34 43 26 M25 41 30 45 35 41 M30 45v8"/>
        <path d="m17 28 8 3m18-3-8 3" strokeWidth="2.5"/>
      </g>}
    </svg>
    {theme === 'phoenix' && <div className="radar-phoenix"><PhoenixMark size="100%"/></div>}
    <div className="radar-readout"><strong>{complete}<span> / {total}</span></strong><small>HABITS COMPLETE</small></div>
  </div>;
}

function Objective({ id, goal, onClick }) {
  const progress = goalProgress(goal);
  return <button className="objective-row" onClick={() => onClick(id)}>
    <span className="objective-marker"><Target size={15}/></span>
    <span className="objective-copy"><strong>{goal.title}</strong><small>{progress === null ? 'Progress not entered' : progress + '% complete'}</small>
      <span className="objective-track"><i style={{width: (progress || 0) + '%'}}/></span></span>
    <ArrowUpRight size={14}/>
  </button>;
}

export function CommandDashboard({ model, go, open, personal }) {
  const today = dayKey(), checked = model.history[today] || [];
  const complete = model.habits.filter(h => checked.includes(h.id)).length;
  const pending = [...model.habits].sort((a,b) => Number(checked.includes(a.id)) - Number(checked.includes(b.id))).slice(0, 4);
  const trades = model.trades.filter(t => t.pnl !== null && t.pnl !== '' && t.pnl !== undefined && Number.isFinite(Number(t.pnl)));
  const pnl = trades.reduce((n,t) => n + Number(t.pnl), 0);
  const quote = quotes[Math.floor(new Date(today + 'T12:00:00').getTime() / 86400000) % quotes.length];
  const metrics = [
    {label:'Personal savings', goal:'savings', Icon:CircleDollarSign},
    {label:'Debt repaid', goal:'debt', Icon:Landmark},
    {label:'Medical fund', goal:'tuition', Icon:GraduationCap},
    {label:'Realized trading P/L', Icon:ChartNoAxesCombined},
  ];
  return <>
    <div className="command-heading">
      <div><div className="system-kicker"><span/> {themes[personal?.theme || 'chosen'].name.toUpperCase()} <b>/</b> 01</div><h1>Command center</h1><p>Your objectives, discipline and financial records at a glance.</p></div>
      <div className="command-date"><span className="live-dot"/> {new Date().toLocaleDateString('en-US', {weekday:'long', month:'short', day:'numeric'})}</div>
    </div>
    <div className="command-grid">
      <section className="command-panel objectives-panel">
        <div className="panel-label"><span>01 / OBJECTIVES</span><Crosshair size={17}/></div>
        <h2>Key objectives</h2>
        <div className="objective-list">{['first-month','debt','tuition'].filter(id => model.goals[id]).map(id =>
          <Objective key={id} id={id} goal={model.goals[id]} onClick={id => open('goal', id)}/>)}</div>
        <button className="panel-link" onClick={() => go('Goal pillars')}>All goal trackers <ArrowUpRight size={14}/></button>
      </section>
      <section className="command-panel radar-panel">
        <div className="panel-label"><span>02 / DISCIPLINE</span><Activity size={17}/></div>
        <CommandRadar complete={complete} total={model.habits.length} theme={personal?.theme}/>
        <button className="panel-link" onClick={() => go('Habits')}>Open habit ledger <ArrowUpRight size={14}/></button>
      </section>
      <section className="command-panel priorities-panel">
        <div className="panel-label"><span>03 / TODAY</span><Flame size={17}/></div>
        <h2>Daily priorities</h2>
        <div className="priority-list">{pending.map(h => <button key={h.id} className={'priority-row ' + (checked.includes(h.id) ? 'done' : '')}
          aria-pressed={checked.includes(h.id)} onClick={() => open('toggle', h.id)}>
          <span className="priority-check">{checked.includes(h.id) && <Check size={13}/>}</span><span>{h.label}</span></button>)}</div>
        <div className="panel-link static"><Flame size={14}/> {streak(model.history)} day activity streak</div>
      </section>
    </div>
    <section className="telemetry-section">
      <div className="command-section-title"><div className="system-kicker"><span/> FINANCIAL TELEMETRY</div><span>Recorded values · USD</span></div>
      <div className="telemetry-grid">{metrics.map(({label, goal, Icon}) => <button className="telemetry-cell" key={label}
        onClick={() => goal ? open('goal', goal) : go('Trading zone', 'journal')}>
        <span className="telemetry-icon"><Icon size={19}/></span><span><small>{label}</small>
          <strong>{goal ? model.goals[goal]?.current == null ? 'Not entered' : formatMoney(model.goals[goal].current) : trades.length ? formatMoney(pnl) : 'Not entered'}</strong></span>
        <ArrowUpRight size={14}/></button>)}</div>
    </section>
    <section className="command-pillars">
      <div className="command-section-title"><div className="system-kicker"><span/> THE SIX PILLARS</div>
        <button className="panel-link" onClick={() => go('Goal pillars')}>View all <ArrowUpRight size={14}/></button></div>
      <div className="pillar-command-grid">{pillars.map((p,i) => {
        const Icon = pillarIcons[p.id];
        return <button className="pillar-command" key={p.id} onClick={() => go('Goal pillars', p.id)}>
          <span className="pillar-command-top"><Icon size={21}/><small>{['I','II','III','IV','V','VI'][i]}</small></span>
          <strong>{p.name}</strong><span>{p.motto}</span>
        </button>;
      })}</div>
    </section>
    <section className="command-philosophy"><Layers3 size={19}/><div><small>PHILOSOPHY OF THE DAY</small><blockquote>{quote[0]}</blockquote><p>{quote[1]}</p></div>
      <button className="panel-link" onClick={() => go('Philosophy')}>Explore <ArrowUpRight size={14}/></button></section>
  </>;
}
