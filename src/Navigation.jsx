import React, { useEffect, useState } from 'react';
import { ChevronDown, Search, Command, X, Layers3, Sparkles, Settings, Moon, CalendarClock } from 'lucide-react';
import { Laurel } from './ImperialArt';
import { PersonalEmblem } from './PersonalExperience';

export const navigationGroups = [
  { title: 'Workspace', range: [0, 6] },
  { title: 'Nocturne', range: [6, 7] },
  { title: 'Reflection & vision', range: [7, 11] },
  { title: 'Inspiration & learning', range: [11, 15] },
  { title: 'The Imperial Day', range: [15, 16] },
];
export function railGroupAction(group) {
  return group.length === 1 ? { kind: 'navigate', label: group[0][0] } : { kind: 'toggle' };
}
export function CommandRail({ items, page, go, open, name, theme }) {
  const [expanded, setExpanded] = useState('');
  useEffect(() => {
    if (!expanded) return;
    const close = e => { if (e.key === 'Escape' || (e.type === 'pointerdown' && !e.target.closest('.command-rail'))) setExpanded(''); };
    window.addEventListener('keydown', close);
    window.addEventListener('pointerdown', close);
    return () => { window.removeEventListener('keydown', close); window.removeEventListener('pointerdown', close); };
  }, [expanded]);
  const select = label => { setExpanded(''); go(label); };
  return <aside className="command-rail" aria-label="Desktop navigation">
    <button className="rail-brand" title="IMPERIUM home" aria-label="IMPERIUM home" onClick={() => select('Home')}><PersonalEmblem theme={theme} size={34}/></button>
    <div className="rail-rule"/>
    <nav className="rail-nav">
      {[...items.slice(0, 6)].map(([label, Icon]) => <button key={label} data-label={label} aria-label={label} aria-current={page === label ? 'page' : undefined}
        className={'rail-button ' + (page === label ? 'active' : '')} onClick={() => select(label)}><Icon size={20}/></button>)}
      <div className="rail-rule"/>
      {[{ title: 'Nocturne', range: [6, 7], Icon: Moon }, { title: 'Reflection & vision', range: [7, 11], Icon: Layers3 }, { title: 'Inspiration & learning', range: [11, 15], Icon: Sparkles }, { title: 'The Imperial Day', range: [15, 16], Icon: CalendarClock }].map(({ title, range, Icon }) => {
        const group = items.slice(...range);
        const action = railGroupAction(group);
        return <div className="rail-group" key={title}>
          <button className={'rail-button ' + (group.some(([label]) => label === page) ? 'active' : '')} data-label={title} aria-label={title} aria-expanded={action.kind === 'toggle' ? expanded === title : undefined}
            onClick={() => action.kind === 'navigate' ? select(action.label) : setExpanded(expanded === title ? '' : title)}><Icon size={20}/></button>
          {action.kind === 'toggle' && expanded === title && <div className="rail-popover"><div className="eyebrow">{title}</div>{group.map(([label, ItemIcon]) =>
            <button className={page === label ? 'active' : ''} key={label} onClick={() => select(label)}><ItemIcon size={17}/>{label}</button>)}</div>}
        </div>;
      })}
    </nav>
    <button className="rail-profile" title={name || 'Workspace settings'} aria-label="Workspace settings" onClick={() => open('settings')}><Settings size={19}/></button>
  </aside>;
}
export function NavigationGroups({ items, page, go, mobile = false }) {
  const [expanded, setExpanded] = useState({ Workspace: true, Nocturne: true, 'Reflection & vision': true, 'Inspiration & learning': !mobile });
  return <div className="navigation-groups">{navigationGroups.map(({ title, range }) => {
    const group = items.slice(...range).filter(([label]) => !mobile || !['Overview','Habits','Trading zone','Personal journal'].includes(label));
    if (!group.length) return null;
    return <section className="nav-group" key={title}>
      <button className="group-toggle" aria-expanded={expanded[title]} onClick={() => setExpanded(s => ({ ...s, [title]: !s[title] }))}>
        {title}<ChevronDown size={14} className={expanded[title] ? 'open' : ''}/>
      </button>
      {expanded[title] && <nav aria-label={title}>{group.map(([label, Icon]) =>
        <button key={label} className={'nav-item ' + (page === label ? 'selected' : '')} onClick={() => go(label)} aria-current={page === label ? 'page' : undefined}>
          <Icon size={18}/><span>{label}</span></button>)}</nav>}
    </section>;
  })}</div>;
}
export function CommandBar({ items, go, onClose }) {
  const [query, setQuery] = useState('');
  const commands = [{label:'Home', Icon:Layers3, page:'Home'}, {label:'Personalization', Icon:Settings, page:'Personalization'}, ...items.map(([label, Icon]) => ({ label, Icon, page: label })),
    { label: 'Infinite Sequence — 369 research laboratory', page: 'Trading zone', section: 'lab' }];
  const aliases = { Overview: 'dashboard home', 'Goal pillars': 'goals', Habits: 'discipline routines', 'The Forge': 'gym workout strength physical', Nocturne: 'night rest sleep',
    'Vision board': 'vision rewards', 'Personal journal': 'journal notes', 'Trading zone': 'trades' };
  const matches = commands.filter(c => (c.label + ' ' + (aliases[c.label] || '')).toLowerCase().includes(query.toLowerCase().trim()));
  return <div className="command-backdrop" onMouseDown={onClose}>
    <section className="command-dialog" role="dialog" aria-modal="true" aria-label="Global command bar" onMouseDown={e => e.stopPropagation()}
      onKeyDown={e => {
        if (e.key === 'Escape') onClose();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const buttons = [...e.currentTarget.querySelectorAll('.command-results button')];
          const index = buttons.indexOf(document.activeElement);
          const next = e.key === 'ArrowDown' ? (index + 1) % buttons.length : (index <= 0 ? buttons.length - 1 : index - 1);
          buttons[next]?.focus();
        }
      }}>
      <div className="command-input"><Search size={20}/><input autoFocus placeholder="Search IMPERIUM sections…" value={query}
        onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && matches[0]) { go(matches[0].page, matches[0].section); onClose(); } }}/>
        <button className="icon-control" aria-label="Close command bar" onClick={onClose}><X size={17}/></button></div>
      <div className="command-results">{matches.length ? matches.map(({ label, Icon, page, section }) =>
        <button key={label} onClick={() => { go(page, section); onClose(); }}>{Icon ? <Icon size={17}/> : <Command size={17}/>} {label}</button>)
        : <p>No matching sections.</p>}</div>
      <small>Enter to open the first result · Esc to close</small>
    </section>
  </div>;
}
export function useCommandShortcut(setOpen) {
  useEffect(() => {
    const keydown = e => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(v => !v); }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [setOpen]);
}
