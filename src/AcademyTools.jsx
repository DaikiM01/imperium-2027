import React, { useEffect, useId, useState } from 'react';
import { formatInTimeZone, getQuarterPositions, getUpcomingTrueOpens, secondsLabel } from './quarterClock';
import { deviceTimeZone } from './personalization';

const asInstant = value => value ? new Date(value) : new Date();

export function SequenceDecoder({ patterns = [] }) {
  const [digits, setDigits] = useState(['3', '3', '3']);
  const sequence = digits.join('-');
  const match = patterns.includes(sequence);
  return <section className="academy-tool-panel" aria-label="Interactive quarter sequence decoder">
    <div className="academy-tool-heading"><span className="eyebrow">INTERACTIVE STUDY TOOL</span><h4>Three nested quarter positions</h4></div>
    <div className="academy-decoder-selectors">{digits.map((digit, index) => <label key={index}><span>{['Highest parent', 'Middle cycle', 'Lowest timeframe'][index]}</span><select value={digit} onChange={event => setDigits(previous => previous.map((item, i) => i === index ? event.target.value : item))}>{['1', '2', '3', '4'].map(value => <option key={value} value={value}>Q{value}</option>)}</select></label>)}</div>
    <div className={`academy-decoder-result ${match ? 'match' : ''}`}><strong>{sequence}</strong><span>{match ? 'Priority pattern match' : 'Not in the priority list'}</span></div>
    <p className="form-note">A match only marks priority for review. It does not qualify a setup; a non-priority pattern is not automatically invalid.</p>
    <details><summary>View account pattern set ({patterns.length})</summary><div className="academy-pattern-list">{patterns.map(pattern => <span key={pattern} className={pattern === sequence ? 'current' : ''}>{pattern}</span>)}</div></details>
  </section>;
}

export function QuarterlyClock({ academy }) {
  const [now, setNow] = useState(() => new Date());
  const [hypothetical, setHypothetical] = useState('');
  const [zone, setZone] = useState('device');
  useEffect(() => { const timer = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(timer); }, []);
  const instant = hypothetical ? asInstant(hypothetical) : now;
  const position = getQuarterPositions(instant);
  const localZone = deviceTimeZone();
  const opens = getUpcomingTrueOpens(instant, zone === 'device' ? localZone : zone);
  const zoneOptions = [['device', `This device · ${localZone}`], ['America/New_York', 'New York'], ['Europe/Paris', 'France'], ['UTC', 'UTC']];
  const cycleItems = [
    ['Daily', `Q${position.daily} · ${position.session}`, position.remaining.daily],
    ['90-minute', `Q${position.ninetyMinute}`, position.remaining.ninetyMinute],
    ['Micro', `Q${position.micro}`, position.remaining.micro],
  ];
  return <section className="academy-tool-panel academy-clock" aria-label="Quarterly Theory clock">
    <div className="academy-tool-heading"><span className="eyebrow">EDUCATIONAL TIME REFERENCE · NO MARKET FEED</span><h4>Quarter clock</h4></div>
    <div className="academy-clock-controls"><label>Analyze a time<input type="datetime-local" value={hypothetical} onChange={event => setHypothetical(event.target.value)}/></label><button type="button" className="outline-button" onClick={() => setHypothetical('')}>Use now</button><label>Upcoming opens display zone<select value={zone} onChange={event => setZone(event.target.value)}>{zoneOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
    <p className="academy-clock-now"><strong>{formatInTimeZone(instant, 'America/New_York')}</strong><span>Cycle assignment stays on America/New_York time. Upcoming Open display defaults to this device’s local zone ({localZone}).</span></p>
    <div className="academy-clock-grid">{cycleItems.map(([label, value, remaining]) => <article key={label}><small>{label}</small><strong>{value}</strong><span>{secondsLabel(remaining)} remaining</span></article>)}</div>
    <p className="academy-clock-sequence">Current nested positions <strong>{position.sequence}</strong></p>
    <div className="academy-next-opens"><strong>Upcoming True Opens</strong>{opens.length ? opens.map((open, index) => <span key={`${open.label}-${index}`}>{open.label} · {open.display}</span>) : <span>No upcoming references found for this time.</span>}</div>
    <details><summary>Review configured True Opens and cycle maps</summary><div className="academy-map-list">{(academy.trueOpens || []).map(item => <div key={item.id || item.cycle}><strong>{item.cycle}</strong><span>{item.chart}</span><span>{item.value}</span></div>)}</div><div className="academy-map-list">{Object.entries(academy.cycleMappings || {}).map(([cycle, map]) => <div key={cycle}><strong>{cycle}</strong><span>{map.chart || 'Reference'}</span><span>{(map.quarters || map.periods || []).map(item => Array.isArray(item) ? item[0] : item).join(' · ') || map.note || map.unassigned || ''}</span></div>)}</div></details><p className="form-note">Quarter partitions are model-defined time references, not exchange-hours claims or price-based entry signals.</p>
  </section>;
}

export function LessonDiagram({ type, title, academy, visualPreferences = {} }) {
  const uniqueId = useId().replace(/:/g, '');
  const [quarter, setQuarter] = useState(3);
  const [side, setSide] = useState('bullish');
  const [variant, setVariant] = useState(1);
  const [showLevels, setShowLevels] = useState(true);
  if (type === 'sequence-decoder') return <SequenceDecoder patterns={academy.priorityPatterns || []}/>;
  if (type === 'quarter-clock') return <QuarterlyClock academy={academy}/>;
  const candleColor = side === 'bullish' ? '#b6a16c' : '#a43b46';
  const candles = [
    { x: 80, top: 94, bottom: 142 }, { x: 148, top: 58, bottom: 126 }, { x: 216, top: 68, bottom: 116 },
  ];
  const setName = `${type || 'illustration'}-${uniqueId}`;
  return <section className="academy-tool-panel academy-diagram-tool" aria-label={`${title} interactive illustration`}>
    <div className="academy-tool-heading"><span className="eyebrow">INTERACTIVE ILLUSTRATION · NO MARKET DATA</span><h4>{title}</h4></div>
    <div className="academy-diagram-controls">
      <div role="group" aria-label="Scenario direction">{['bullish', 'bearish'].map(value => <button type="button" key={value} className={side === value ? 'active-filter' : ''} aria-pressed={side === value} onClick={() => setSide(value)}>{value}</button>)}</div>
      <label>Quarter<select value={quarter} onChange={event => setQuarter(Number(event.target.value))}>{[1, 2, 3, 4].map(value => <option key={value} value={value}>Q{value}</option>)}</select></label>
      {setName.includes('fill') && <label>Variant<select value={variant} onChange={event => setVariant(Number(event.target.value))}>{[1, 2, 3].map(value => <option key={value} value={value}>Variant {value}</option>)}</select></label>}
      <label className="academy-inline-toggle"><input type="checkbox" checked={showLevels} onChange={event => setShowLevels(event.target.checked)}/> Show reference levels</label>
    </div>
    <div className="academy-svg-wrap"><svg viewBox="0 0 320 190" role="img" aria-label={`${side} ${title} conceptual chart, selected quarter Q${quarter}`}>
      <defs><linearGradient id={`academy-gap-${setName}`} x1="0" x2="1"><stop stopColor="#c5a059" stopOpacity=".08"/><stop offset="1" stopColor="#c5a059" stopOpacity=".32"/></linearGradient></defs>
      {[35, 80, 125, 170].map((y, index) => <g key={y}><line x1="38" x2="296" y1={y} y2={y} stroke={showLevels ? 'rgba(197,160,89,.12)' : 'rgba(255,255,255,.035)'}/><text x="8" y={y + 4} fill="#82795f" fontSize="9">{`Q${index + 1}`}</text></g>)}
      {visualPreferences.quarters !== false && <rect x={38 + (quarter - 1) * 64} y="22" width="62" height="154" fill="rgba(197,160,89,.045)" stroke="rgba(197,160,89,.42)" strokeDasharray="3 4"/>}
      {showLevels && visualPreferences.levels !== false && <><line x1="38" x2="296" y1="48" y2="48" stroke="#a33b46" strokeDasharray="5 4"/><line x1="38" x2="296" y1="148" y2="148" stroke="#c5a059" strokeDasharray="4 5"/></>}
      {visualPreferences.trueOpens !== false && <><line x1="45" x2="287" y1="66" y2="66" stroke="#b8a370" strokeOpacity=".45" strokeDasharray="2 5"/><line x1="45" x2="287" y1="132" y2="132" stroke="#b8a370" strokeOpacity=".45" strokeDasharray="2 5"/></>}
      {visualPreferences.previous && <circle cx="112" cy="104" r="5" fill="#c4a259"/>}{visualPreferences.invalid && <circle cx="225" cy="100" r="5" fill="none" stroke="#a33b46" strokeDasharray="2 2"/>}
      {type === 'fvg' || type === 'smt-fill' ? <><rect x="118" y="69" width="96" height="32" fill={`url(#academy-gap-${setName})`} stroke="#b99b57" strokeDasharray={variant === 2 ? '3 3' : 'none'}/>{candles.map((c, index) => <g key={c.x}><line x1={c.x + 8} x2={c.x + 8} y1={c.top - 14} y2={c.bottom + 14} stroke={candleColor}/><rect x={c.x} y={c.top} width="16" height={Math.max(8, c.bottom - c.top)} fill={index === 1 ? candleColor : 'rgba(197,160,89,.22)'} stroke={candleColor}/></g>)}</> : <><path d={side === 'bullish' ? 'M48 140 L84 122 L112 126 L143 76 L169 96 L199 64 L227 79 L264 42 L292 50' : 'M48 42 L84 58 L112 48 L143 91 L169 74 L199 120 L227 101 L264 147 L292 132'} fill="none" stroke="#c5a059" strokeWidth="2.4"/><circle cx="143" cy={side === 'bullish' ? '76' : '91'} r="5" fill="#a43b46"/><circle cx="264" cy={side === 'bullish' ? '42' : '147'} r="4" fill="#dfc389"/></>}
      <text x="40" y="187" fill="#8b8068" fontSize="9">ILLUSTRATIVE · NOT HISTORICAL PRICE</text>
    </svg></div>
    <p className="form-note">Adjust the view to study a conceptual relationship. This diagram is illustrative and is not connected to market data or an external chart.</p>
  </section>;
}
