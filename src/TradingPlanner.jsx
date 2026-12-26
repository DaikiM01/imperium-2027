import React, { useState } from 'react';
import { dayKey, formatMoney } from './data';
import { newId } from './Editor';

export function TradingPlanner({ value = {}, update }) {
  const date = dayKey();
  const [day, setDay] = useState(date);
  const [account, setAccount] = useState('');
  const [payoutAccount, setPayoutAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [payoutDate, setPayoutDate] = useState(date);
  const plan = value.plans?.[day] || {};
  const patchPlan = (key, text) => update(v => ({...v, plans:{...v.plans, [day]:{...v.plans?.[day], [key]:text}}}));
  function addAccount(e) {
    e.preventDefault();
    const name = account.trim();
    if (!name || (value.accounts || []).includes(name)) return;
    update(v => ({...v, accounts:[...(v.accounts || []),name]})); setAccount('');
  }
  function addPayout(e) {
    e.preventDefault();
    if (!payoutAccount.trim() || !Number.isFinite(Number(amount)) || Number(amount) <= 0) return;
    const entry = {id:newId(), account:payoutAccount.trim(), amount:Number(amount), date:payoutDate};
    update(v => ({...v, payouts:[entry,...(v.payouts || [])]})); setAmount('');
  }
  return <div className="trading-planner">
    <section className="panel"><div className="eyebrow">DAILY PREPARATION</div><h2>Trading planner</h2>
      <label className="personal-field">Session date<input type="date" value={day} onChange={e => setDay(e.target.value || date)}/></label>
      {[[ 'thesis','Market thesis'],['conditions','Entry conditions'],['risk','Risk limits'],['review','End-of-day review']].map(([key,label]) =>
        <label className="personal-field" key={key}>{label}<textarea value={plan[key] || ''} onChange={e => patchPlan(key,e.target.value)} rows={3}/></label>)}
    </section>
    <section className="panel"><div className="eyebrow">RECORD KEEPING</div><h2>Accounts & payouts</h2>
      <form className="personal-quote-form" onSubmit={addAccount}><input value={account} onChange={e => setAccount(e.target.value)} placeholder="Account label" required maxLength={80}/><button className="outline-button">Add account label</button></form>
      <p>{(value.accounts || []).join(' · ') || 'No account labels recorded.'}</p>
      <form className="personal-quote-form" onSubmit={addPayout}>
        <input placeholder="Account label" value={payoutAccount} onChange={e => setPayoutAccount(e.target.value)} required maxLength={80}/>
        <input type="number" min=".01" step=".01" placeholder="Payout USD" value={amount} onChange={e => setAmount(e.target.value)} required/>
        <input type="date" value={payoutDate} onChange={e => setPayoutDate(e.target.value)} required/>
        <button className="outline-button">Record payout</button></form>
      {(value.payouts || []).map(p => <div className="payout-row" key={p.id}><span>{p.account} · {p.date}</span><strong>{formatMoney(p.amount)}</strong>
        <button className="text-link" onClick={() => update(v => ({...v, payouts:(v.payouts || []).filter(x => x.id !== p.id)}))}>Remove</button></div>)}
      <small>Records only. No money is transferred.</small>
    </section>
  </div>;
}
