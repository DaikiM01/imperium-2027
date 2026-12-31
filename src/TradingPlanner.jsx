import React, { useState } from 'react';
import { dayKey } from './data';
import { PayoutLedger } from './PayoutLedger.jsx';

export function TradingPlanner({ value = {}, update, legacyEvents = [], updateLegacyEvents, initialAction = '', onQuickActionConsumed }) {
  const date = dayKey();
  const [day, setDay] = useState(date);
  const [account, setAccount] = useState('');
  const plan = value.plans?.[day] || {};
  const patchPlan = (key, text) => update(v => ({...v, plans:{...v.plans, [day]:{...v.plans?.[day], [key]:text}}}));
  function addAccount(e) {
    e.preventDefault();
    const name = account.trim();
    if (!name || (value.accounts || []).includes(name)) return;
    update(v => ({...v, accounts:[...(v.accounts || []),name]})); setAccount('');
  }
  return <div className="trading-planner">
    <section className="panel"><div className="eyebrow">DAILY PREPARATION</div><h2>Trading planner</h2>
      <label className="personal-field">Session date<input type="date" value={day} onChange={e => setDay(e.target.value || date)}/></label>
      {[[ 'thesis','Market thesis'],['conditions','Entry conditions'],['risk','Risk limits'],['review','End-of-day review']].map(([key,label]) =>
        <label className="personal-field" key={key}>{label}<textarea value={plan[key] || ''} onChange={e => patchPlan(key,e.target.value)} rows={3}/></label>)}
    </section>
    <section className="panel"><div className="eyebrow">CONNECTED ACCOUNT LABELS</div><h2>Trading account labels</h2>
      <form className="personal-quote-form" onSubmit={addAccount}><input value={account} onChange={e => setAccount(e.target.value)} placeholder="Account label" required maxLength={80}/><button className="outline-button">Add account label</button></form>
      <p>{(value.accounts || []).join(' · ') || 'No account labels recorded.'}</p>
      <small>Existing labels remain available to the Trading Journal. Prop firm accounts can also be added under each firm in the ledger below.</small>
    </section>
    <PayoutLedger value={value} legacyEvents={legacyEvents} update={update} updateLegacyEvents={updateLegacyEvents} initialAction={initialAction} onQuickActionConsumed={onQuickActionConsumed}/>
  </div>;
}
