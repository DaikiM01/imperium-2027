import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Activity, Crosshair, Check, CircleDollarSign, Landmark, ChartNoAxesCombined, Flame, Layers3, Target, BookOpen, NotebookPen, Dumbbell, Pencil, Trash2, Plus, X } from 'lucide-react';
import { quotes, dayKey, streak, goalProgress, formatMoney } from './data';
import { PhoenixMark } from './PersonalExperience';
import { themes, quickRecordChoices, normalizeCommandCenter, personalizedGreeting } from './personalization';
import { dailyHabitSummary, habitQualifies, habitValue, setHabitCompletion, toggleHabitCompletion } from './habitModel';
import { deviceTimeZone, formatLocalTime } from './personalization';
import { formatObjectiveValue, resolveFinancialTracker } from './objectiveModel.js';
import { formatLedgerAmount, getPayoutLedgerAnalytics, normalizePayoutLedger } from './payoutLedgerModel.js';
import { pillarIconFor } from './Views';

const point = (radius, angle) => {
  const a = (angle - 90) * Math.PI / 180;
  return [160 + radius * Math.cos(a), 160 + radius * Math.sin(a)];
};

export function DisciplineEmblem({ theme = 'chosen', size = 48 }) {
  if (theme === 'phoenix') return <span className="discipline-emblem" role="img" aria-label="Phoenix discipline emblem"><PhoenixMark size={size}/></span>;
  return <svg className="discipline-emblem" role="img" width={size} height={size} viewBox="0 0 64 58" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-label="Chosen One wolf emblem">
    <path d="M4 2 23 15 30 12 37 15 56 2 51 29 43 41 30 53 17 41 9 29Z M4 2 17 26 30 33 43 26 56 2 M17 26 15 34 30 44 45 34 43 26 M25 41 30 45 35 41 M30 45v8"/>
    <path d="m17 28 8 3m18-3-8 3" strokeWidth="2.5"/>
  </svg>;
}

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

function DailyHabit({ habit, model, today, updateModel }) {
  const toggleLock = useRef(false);
  const value = habitValue(model.history, model.habitValues, today, habit);
  const done = habitQualifies(model.history, model.habitValues, today, habit);
  const setValue = next => updateModel(current => setHabitCompletion(current, habit.id, today, next));
  const toggle = () => {
    if (toggleLock.current) return;
    toggleLock.current = true;
    window.setTimeout(() => { toggleLock.current = false; }, 350);
    updateModel(current => toggleHabitCompletion(current, habit.id, today));
  };
  if (habit.trackingType === 'boolean') return <button type="button" className={'priority-row ' + (done ? 'done' : '')}
    aria-pressed={done} onClick={toggle}>
    <span className="priority-check">{done && <Check size={13}/>}</span><span>{habit.label}</span>
    <small className="priority-action">{done ? 'Undo' : 'Complete'}</small>
  </button>;
  return <div className={'priority-row priority-number-row ' + (done ? 'done' : '')}>
    <label className="priority-number-label"><span>{habit.label}</span><small>{habit.unit}{habit.target != null ? ' · target ' + habit.target : ''}</small></label>
    <input aria-label={habit.label + ' progress'} type="number" min="0" step="any" max={habit.target ?? undefined}
      value={value || ''} onChange={event => setValue(event.target.value)}/>
    <button type="button" className="priority-action" aria-pressed={done} onClick={() => setValue(done ? 0 : (habit.target ?? 1))}>
      {done ? 'Undo' : 'Complete'}
    </button>
  </div>;
}

export function CommandDashboard({ model, go, open, personal, updateModel = () => {} }) {
  const [now, setNow] = useState(() => new Date());
  const [quickRecordOpen, setQuickRecordOpen] = useState(false);
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  const greeting = personalizedGreeting(personal, now, model.name || 'Monarch');
  const commandCenter = normalizeCommandCenter(personal?.commandCenter);
  const cardOrder = id => commandCenter.cardOrder.indexOf(id);
  const hidden = id => commandCenter.hiddenCards.includes(id);
  const today = dayKey(now);
  const daily = dailyHabitSummary(model, today);
  const trades = (model.trades || []).filter(t => t.pnl !== null && t.pnl !== '' && t.pnl !== undefined && Number.isFinite(Number(t.pnl)));
  const pnl = trades.reduce((n,t) => n + Number(t.pnl), 0);
  const quote = quotes[Math.floor(new Date(today + 'T12:00:00').getTime() / 86400000) % quotes.length];
  const trackers = Array.isArray(model.financialTrackers) ? model.financialTrackers : [];
  const ledger = getPayoutLedgerAnalytics(normalizePayoutLedger(model.tradingPlanner || {}, model.tradingPerformance?.propEvents || []));
  const automaticMetrics = [
    { label: 'Realized trading P/L', value: trades.length ? formatMoney(pnl) : 'No closed trades', context: `${trades.length} journal records with realized P/L`, Icon: ChartNoAxesCombined, onClick: () => go('Trading zone', 'journal') },
    ...ledger.currencies.flatMap(item => [
      { label: `Payouts received · ${item.currency}`, value: formatLedgerAmount(item.totalReceived, item.currency), context: `${item.payoutCount} received payouts`, Icon: CircleDollarSign },
      { label: `Recorded expenses · ${item.currency}`, value: formatLedgerAmount(item.totalExpenses, item.currency), context: 'Prop firm ledger expenses', Icon: Landmark },
      { label: `Net payout income · ${item.currency}`, value: formatLedgerAmount(item.net, item.currency), context: 'Received payouts minus recorded expenses', Icon: ChartNoAxesCombined },
    ]),
  ];
  return <div className={'command-dashboard ' + (commandCenter.density === 'compact' ? 'is-compact' : '')}>
    <div className="mobile-command-intro">
      <DisciplineEmblem theme={personal?.theme || 'chosen'} size={48}/>
      <div><span className="system-kicker"><i/> PERSONAL SYSTEM</span><strong aria-live="polite">{greeting}</strong>
        <time dateTime={now.toISOString()}>{formatLocalTime(now, personal?.timeFormat || '24h', deviceTimeZone())} · {now.toLocaleDateString(undefined, {weekday:'long', month:'long', day:'numeric'})}</time>
      </div>
    </div>
    <div className="command-heading">
      <div><div className="system-kicker"><span/> {themes[personal?.theme || 'chosen'].name.toUpperCase()} <b>/</b> 01</div><p className="command-greeting" aria-live="polite">{greeting}</p><h1>Command center</h1><p>Your objectives, discipline and financial records at a glance.</p></div>
      <div className="command-date"><span className="live-dot"/> {now.toLocaleDateString('en-US', {weekday:'long', month:'short', day:'numeric'})}</div>
    </div>
    <div className="command-dashboard-body">
    <section className="quick-record-panel" aria-label="Quick Record" hidden={hidden('quick-record')} style={{order:cardOrder('quick-record')}}>
      <div className="quick-record-heading"><div><span className="system-kicker"><span/> QUICK RECORD</span><small>Open an existing IMPERIUM form</small></div>
        <button type="button" className="gold-button" aria-expanded={quickRecordOpen} onClick={() => setQuickRecordOpen(value => !value)}>{quickRecordOpen ? <X size={15}/> : <Plus size={15}/>} {quickRecordOpen ? 'Close' : 'Quick Record'}</button></div>
      {quickRecordOpen && <div className="quick-record-actions">{(personal?.quickRecordActions || []).map(action => {
        const labels = Object.fromEntries(quickRecordChoices);
        const icons = {trade:Activity,habit:Check,workout:Dumbbell,journal:NotebookPen,payout:CircleDollarSign,expense:Landmark,goal:Target};
        const Icon = icons[action];
        if (!Icon) return null;
        return <button type="button" key={action} onClick={() => {
          setQuickRecordOpen(false);
          if (action === 'trade') open('trade');
          else if (action === 'habit') open('habit');
          else if (action === 'workout') go('The Forge');
          else if (action === 'journal') open('journal');
          else if (action === 'goal') open('goal');
          else go('Trading zone', action);
        }}><Icon size={17}/><span>{labels[action]}</span><ArrowUpRight size={14}/></button>;
      })}</div>}
    </section>
    <div className="command-grid" hidden={hidden('focus')} style={{order:cardOrder('focus')}}>
      <section className="command-panel objectives-panel">
        <div className="panel-label"><span>01 / OBJECTIVES</span><Crosshair size={17}/></div>
        <h2>Key objectives</h2>
        <div className="objective-list">{Object.entries(model.goals || {}).slice(0, 3).map(([id, goal]) =>
          <Objective key={id} id={id} goal={goal} onClick={id => open('goal', id)}/>)}</div>
        <button className="panel-link" onClick={() => go('Goal pillars')}>All goal trackers <ArrowUpRight size={14}/></button>
      </section>
      <section className="command-panel radar-panel">
        <div className="panel-label"><span>02 / DISCIPLINE</span><Activity size={17}/></div>
        <CommandRadar complete={daily.completed} total={daily.total} theme={personal?.theme}/>
        <p className="discipline-percent">{daily.percent == null ? 'No habits scheduled today' : daily.percent + '% of today’s scheduled habits complete'}</p>
        <button className="panel-link" onClick={() => go('Habits')}>Open habit ledger <ArrowUpRight size={14}/></button>
      </section>
      <section className="command-panel priorities-panel">
        <div className="panel-label"><span>03 / TODAY</span><Flame size={17}/></div>
        <h2>Daily priorities</h2>
        <div className="priority-list">{daily.habits.length ? daily.habits.map(habit => <DailyHabit key={habit.id} habit={habit} model={model} today={today} updateModel={updateModel}/>) :
          <p className="empty-state">No active habits are scheduled for today.</p>}</div>
        <div className="panel-link static"><Flame size={14}/> {streak(model.history)} day activity streak</div>
      </section>
    </div>
    <section className="mobile-command-quick-actions" aria-label="Quick access" hidden={hidden('quick-links')} style={{order:cardOrder('quick-links')}}>
      <button onClick={() => go('Trading zone')}><Activity size={17}/> Trading</button>
      <button onClick={() => go('Trading zone', 'academy')}><BookOpen size={17}/> Academy</button>
      <button onClick={() => go('Personal journal')}><NotebookPen size={17}/> Journal</button>
      <button onClick={() => go('Goal pillars')}><Target size={17}/> Goals</button>
    </section>
    <button type="button" className="mobile-forge-link" hidden={hidden('forge')} style={{order:cardOrder('forge')}} onClick={() => go('The Forge')}><Dumbbell size={16}/><span>THE FORGE <small>Physical ascension</small></span><ArrowUpRight size={15}/></button>
    <section className="telemetry-section" hidden={hidden('telemetry')} style={{order:cardOrder('telemetry')}}>
      <div className="command-section-title"><div className="system-kicker"><span/> FINANCIAL TELEMETRY</div><button type="button" className="panel-link" onClick={() => open('financial')}><CircleDollarSign size={14}/> Add tracker</button></div>
      <div className="telemetry-grid">
        {trackers.map(tracker => { const value = resolveFinancialTracker(model, tracker); return <article className="telemetry-card" key={tracker.id}>
          <button type="button" className="telemetry-cell telemetry-cell-main" onClick={() => open('financial', tracker.id)}>
            <span className="telemetry-icon"><CircleDollarSign size={19}/></span><span><small>{tracker.title} · manual</small>
              <strong>{formatObjectiveValue(value.current, value.unit)}</strong><em>{value.target == null ? 'No target set' : `Target ${formatObjectiveValue(value.target, value.unit)}`}{value.deadline ? <> · {value.deadline}</> : null}</em></span><ArrowUpRight size={14}/>
          </button>
          <div className="telemetry-card-actions"><button type="button" className="small-icon" aria-label={`Edit ${tracker.title}`} onClick={() => open('financial', tracker.id)}><Pencil size={14}/></button>
            <button type="button" className="small-icon danger" aria-label={`Manage or remove ${tracker.title}`} onClick={() => open('financial', tracker.id)}><Trash2 size={14}/></button></div>
        </article>; })}
        {automaticMetrics.map(metric => { const Element = metric.onClick ? 'button' : 'article'; return <Element {...(metric.onClick ? { type: 'button', onClick: metric.onClick } : {})} className="telemetry-cell telemetry-auto" key={metric.label}>
          <span className="telemetry-icon"><metric.Icon size={19}/></span><span><small>{metric.label} · automatic</small><strong>{metric.value}</strong><em>{metric.context}</em></span>{metric.onClick && <ArrowUpRight size={14}/>}
        </Element>; })}
        {!trackers.length && !automaticMetrics.length && <p className="telemetry-empty">No financial trackers or automatic ledger values yet.</p>}
      </div>
    </section>
    <section className="command-pillars" hidden={hidden('pillars')} style={{order:cardOrder('pillars')}}>
      <div className="command-section-title"><div className="system-kicker"><span/> PERSONAL PILLARS</div>
        <button className="panel-link" onClick={() => go('Goal pillars')}>View all <ArrowUpRight size={14}/></button></div>
      <div className="pillar-command-grid">{(model.pillars || []).map((p,i) => {
        const Icon = pillarIconFor(p);
        return <button className="pillar-command" key={p.id} onClick={() => go('Goal pillars', p.id)}>
          <span className="pillar-command-top"><Icon size={21}/><small>{['I','II','III','IV','V','VI'][i]}</small></span>
          <strong>{p.name}</strong><span>{p.description || p.motto}</span>
        </button>;
      })}{!model.pillars?.length && <p className="telemetry-empty">No personal pillars yet. Add one in Goal trackers.</p>}</div>
    </section>
    <section className="command-philosophy" hidden={hidden('philosophy')} style={{order:cardOrder('philosophy')}}><Layers3 size={19}/><div><small>PHILOSOPHY OF THE DAY</small><blockquote>{quote[0]}</blockquote><p>{quote[1]}</p></div>
      <button className="panel-link" onClick={() => go('Philosophy')}>Explore <ArrowUpRight size={14}/></button></section>
    </div>
  </div>;
}
