import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ChevronDown, ChevronRight, Pencil, Plus, ReceiptText, Trash2, WalletCards } from 'lucide-react';
import { dayKey } from './data';
import { addEventTransactions, deleteLedgerRecord, formatLedgerAmount, getPayoutLedgerAnalytics, normalizePayoutLedger, persistPayoutLedger, renamePayoutFirm, upsertLedgerRecord } from './payoutLedgerModel.js';

const newRecordId = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`}`;
const amountNumber = value => value === '' || value == null ? NaN : Number(value);

function useLedger(value, legacyEvents, update) {
  const ledger = useMemo(() => normalizePayoutLedger(value, legacyEvents), [value, legacyEvents]);
  const change = mutate => update(current => {
    const latest = normalizePayoutLedger(current, legacyEvents);
    return persistPayoutLedger(current, mutate(latest));
  });
  return [ledger, change];
}

function LedgerForm({ kind, firm, firms = [], accounts = [], initial, onCancel, onSave }) {
  const [selectedFirmId, setSelectedFirmId] = useState(initial?.firmId || firm?.id || '');
  const [draft, setDraft] = useState(() => ({
    amount: initial?.amount ?? '',
    date: initial?.date || dayKey(),
    currency: initial?.currency || firm?.currency || 'USD',
    accountId: initial?.accountId || '',
    status: initial?.status || 'received',
    reference: initial?.reference || '',
    category: initial?.category || 'Evaluation fee',
    notes: initial?.notes || '',
  }));
  const [error, setError] = useState('');
  const locked = useRef(false);
  const isPayout = kind === 'payout';
  const selectedFirm = firms.find(item => item.id === selectedFirmId) || (firm?.id === selectedFirmId ? firm : null);
  const selectedAccounts = accounts.filter(item => item.firmId === selectedFirmId);
  function submit(event) {
    event.preventDefault();
    if (locked.current) return;
    const amount = amountNumber(draft.amount);
    if (!Number.isFinite(amount) || amount <= 0) { setError('Enter an amount greater than zero.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) { setError('Choose a valid transaction date.'); return; }
    locked.current = true;
    const account = selectedAccounts.find(item => item.id === draft.accountId);
    onSave({
      ...initial,
      id: initial?.id || newRecordId(kind),
      firmId: selectedFirm?.id || '',
      firmName: selectedFirm?.name || '',
      accountId: account?.id || '',
      accountLabel: account?.label || (selectedFirm?.id === initial?.firmId ? initial?.accountLabel : '') || '',
      amount,
      currency: draft.currency,
      date: draft.date,
      status: isPayout ? draft.status : undefined,
      category: isPayout ? undefined : draft.category,
      reference: draft.reference.trim(),
      notes: draft.notes.trim(),
      legacySource: undefined,
      legacySourceId: undefined,
    });
    onCancel();
  }
  return <form className="ledger-entry-form" onSubmit={submit} aria-label={isPayout ? 'Payout transaction' : 'Expense transaction'}>
    <div className="ledger-form-heading"><strong>{initial ? 'Correct transaction' : isPayout ? 'Record payout' : 'Record expense'}</strong><button type="button" className="text-link" onClick={onCancel}>Cancel</button></div>
    <div className="ledger-form-grid">
      <label>Prop firm<select value={selectedFirmId} onChange={event => { setSelectedFirmId(event.target.value); setDraft(current => ({ ...current, accountId: '' })); }}><option value="">Unassigned</option>{firms.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>Amount<input autoFocus type="number" min="0.01" step="any" inputMode="decimal" required value={draft.amount} onChange={event => setDraft(current => ({ ...current, amount: event.target.value }))}/></label>
      <label>Date<input type="date" required value={draft.date} onChange={event => setDraft(current => ({ ...current, date: event.target.value }))}/></label>
      <label>Currency<input required maxLength="3" pattern="[A-Za-z]{3}" value={draft.currency} onChange={event => setDraft(current => ({ ...current, currency: event.target.value.toUpperCase() }))}/></label>
      <label>Funded / evaluation account<select value={draft.accountId} onChange={event => setDraft(current => ({ ...current, accountId: event.target.value }))}><option value="">No account selected</option>{selectedAccounts.map(account => <option key={account.id} value={account.id}>{account.label} · {account.kind}</option>)}</select></label>
      {isPayout ? <label>Status<select value={draft.status} onChange={event => setDraft(current => ({ ...current, status: event.target.value }))}><option value="received">Received</option><option value="pending">Pending</option></select></label> : <label>Expense type<select value={draft.category} onChange={event => setDraft(current => ({ ...current, category: event.target.value }))}>{['Evaluation purchase','Activation fee','Reset','Subscription','Other'].map(item => <option key={item}>{item}</option>)}</select></label>}
      <label>Reference (optional)<input maxLength="100" value={draft.reference} onChange={event => setDraft(current => ({ ...current, reference: event.target.value }))}/></label>
      <label className="ledger-form-wide">Notes (optional)<textarea rows="2" maxLength="500" value={draft.notes} onChange={event => setDraft(current => ({ ...current, notes: event.target.value }))}/></label>
    </div>
    {error && <p className="ledger-form-error" role="alert">{error}</p>}
    <button type="submit" className="gold-button"><Plus size={14}/>{initial ? 'Save correction' : isPayout ? 'Confirm payout' : 'Save expense'}</button>
  </form>;
}

function amountRows(entries) {
  const grouped = new Map();
  for (const entry of entries) grouped.set(entry.currency, (grouped.get(entry.currency) || 0) + entry.amount);
  return [...grouped].sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => ({ currency, amount }));
}

function TransactionRow({ item, kind, onEdit, onDelete }) {
  const payout = kind === 'payout';
  return <article className={`ledger-transaction ${payout ? 'payout' : 'expense'}`}>
    <div className="ledger-transaction-copy"><strong>{payout ? item.status === 'pending' ? 'Pending payout' : 'Received payout' : item.category || 'Expense'}</strong><small>{item.date || 'Date not recorded'}{item.accountLabel ? ` · ${item.accountLabel}` : ''}{item.reference ? ` · ${item.reference}` : ''}</small>{item.notes && <small className="ledger-notes">{item.notes}</small>}</div>
    <strong className="ledger-transaction-amount">{payout && item.status === 'pending' ? 'Pending · ' : ''}{formatLedgerAmount(item.amount, item.currency)}</strong>
    <div className="ledger-transaction-actions"><button type="button" className="small-icon" aria-label={`Edit ${payout ? 'payout' : 'expense'}`} onClick={onEdit}><Pencil size={14}/></button><button type="button" className="small-icon danger" aria-label={`Delete ${payout ? 'payout' : 'expense'}`} onClick={onDelete}><Trash2 size={14}/></button></div>
  </article>;
}

export function PayoutLedger({ value = {}, legacyEvents = [], update, updateLegacyEvents, initialAction = '', onQuickActionConsumed }) {
  const [ledger, change] = useLedger(value, legacyEvents, update);
  const analytics = useMemo(() => getPayoutLedgerAnalytics(ledger), [ledger]);
  const [firmName, setFirmName] = useState('');
  const [firmCurrency, setFirmCurrency] = useState('USD');
  const [expanded, setExpanded] = useState({});
  const [form, setForm] = useState(null);
  const [accountDraft, setAccountDraft] = useState(null);
  const [firmEdit, setFirmEdit] = useState(null);
  const [firmEditError, setFirmEditError] = useState('');
  useEffect(() => { if (initialAction === 'payout' || initialAction === 'expense') { setForm({ kind: initialAction, firmId: '', quick: true }); onQuickActionConsumed?.(); } }, [initialAction, onQuickActionConsumed]);
  const firms = ledger.firms;

  function addFirm(event) {
    event.preventDefault();
    const name = firmName.trim();
    if (!name || firms.some(item => item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return;
    change(current => ({ ...current, firms: [...current.firms, { id: newRecordId('firm'), name, currency: firmCurrency }] }));
    setFirmName('');
  }
  function saveRecord(kind, record) {
    change(current => upsertLedgerRecord(current, kind === 'payout' ? 'payouts' : 'expenses', record));
  }
  function saveFirmName(event) {
    event.preventDefault();
    if (!firmEdit) return;
    const name = firmEdit.name.trim();
    if (!name) { setFirmEditError('Enter a firm name.'); return; }
    if (firms.some(item => item.id !== firmEdit.id && item.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setFirmEditError('A firm with this name already exists. Choose a distinct name; records will not be merged.'); return;
    }
    const oldName = firms.find(item => item.id === firmEdit.id)?.name;
    change(current => renamePayoutFirm(current, firmEdit.id, name));
    if (oldName && updateLegacyEvents) updateLegacyEvents(events => (Array.isArray(events) ? events : []).map(item => item?.firm === oldName ? { ...item, firm: name } : item));
    setFirmEdit(null); setFirmEditError('');
  }
  function removeRecord(kind, record) {
    const label = kind === 'payout' ? 'payout' : 'expense';
    if (!window.confirm(`Delete this ${label} record? This only removes this transaction from the ledger.`)) return;
    change(current => deleteLedgerRecord(current, kind === 'payout' ? 'payouts' : 'expenses', record.id));
    if (form?.id === record.id) setForm(null);
  }
  function saveAccount(event, firm) {
    event.preventDefault();
    const label = accountDraft?.label?.trim();
    if (!label) return;
    const account = { id: newRecordId('firm-account'), firmId: firm.id, label, kind: accountDraft.kind, status: 'active' };
    update(current => {
      const normalized = normalizePayoutLedger(current, legacyEvents);
      const nextPlanner = persistPayoutLedger(current, { ...normalized, accounts: [...normalized.accounts, account] });
      const oldLabels = Array.isArray(current.accounts) ? current.accounts : [];
      if (!oldLabels.includes(label)) nextPlanner.accounts = [...oldLabels, label];
      return nextPlanner;
    });
    setAccountDraft(null);
  }
  function rowsForFirm(firm) {
    return {
      payouts: ledger.payouts.filter(item => item.firmId === firm.id || (!item.firmId && item.firmName.toLocaleLowerCase() === firm.name.toLocaleLowerCase())),
      expenses: ledger.expenses.filter(item => item.firmId === firm.id || (!item.firmId && item.firmName.toLocaleLowerCase() === firm.name.toLocaleLowerCase())),
      accounts: ledger.accounts.filter(item => item.firmId === firm.id),
      accountTotals: analytics.currencies.flatMap(currency => currency.byFirm.filter(item => item.id === firm.id).flatMap(item => item.accounts.map(account => ({ ...account, currency: currency.currency })))),
    };
  }
  const unassignedPayouts = ledger.payouts.filter(item => !item.firmId && !item.firmName);
  const unassignedExpenses = ledger.expenses.filter(item => !item.firmId && !item.firmName);
  const editRecord = (item, kind) => {
    setForm({ kind, record: item, firmId: item.firmId });
    if (!item.firmId) setExpanded(current => ({ ...current, unassigned: true }));
    else setExpanded(current => ({ ...current, [item.firmId]: true }));
  };
  const renderRows = (rows, kind) => rows.length ? rows.slice().sort((a, b) => b.date.localeCompare(a.date)).map(item => <TransactionRow key={`${kind}-${item.id}`} item={item} kind={kind} onEdit={() => editRecord(item, kind)} onDelete={() => removeRecord(kind, item)}/>) : <p className="ledger-empty-inline">No {kind === 'payout' ? 'payouts' : 'expenses'} recorded.</p>;

  return <section className="panel payout-ledger-panel">
    <div className="eyebrow">RECORD KEEPING · TRANSACTION LEDGER</div>
    <h2>Accounts & payouts</h2>
    <p className="ledger-intro">Payouts and expenses are separate transactions. Totals stay grouped by currency and only received payouts count toward income.</p>
    {analytics.currencies.length ? <div className="ledger-summary-grid">{analytics.currencies.map(item => <article key={item.currency} className="ledger-summary-card"><span>{item.currency} · LIFETIME</span><strong>{formatLedgerAmount(item.totalReceived, item.currency)}</strong><small>{item.payoutCount} received · {formatLedgerAmount(item.pending, item.currency)} pending</small><small>Net after expenses {formatLedgerAmount(item.net, item.currency)}</small></article>)}</div> : <div className="ledger-empty-state"><WalletCards size={19}/><span>No payout or expense totals yet. Add a firm and record transactions when you have them.</span></div>}
    <form className="ledger-firm-create" onSubmit={addFirm}><label>Prop firm<input required maxLength="80" placeholder="Firm name" value={firmName} onChange={event => setFirmName(event.target.value)}/></label><label>Default currency<input aria-label="Firm default currency" required maxLength="3" pattern="[A-Za-z]{3}" value={firmCurrency} onChange={event => setFirmCurrency(event.target.value.toUpperCase())}/></label><button className="outline-button" type="submit"><Plus size={14}/> Add firm</button></form>
    {form?.quick && <LedgerForm key={form.kind + '-quick'} kind={form.kind} firms={firms} accounts={ledger.accounts} initial={null} onCancel={() => setForm(null)} onSave={record => saveRecord(form.kind, record)}/>}

    <div className="payout-firm-list">{firms.map(firm => {
      const rows = rowsForFirm(firm);
      const receivedRows = rows.payouts.filter(item => item.status === 'received');
      const summary = amountRows(receivedRows);
      const firmForm = form && (form.firmId === firm.id || !form.firmId && form.record?.firmName === firm.name);
      return <article className="payout-firm-card" key={firm.id}>
        <div className="payout-firm-heading"><button type="button" className="payout-firm-toggle" aria-expanded={!!expanded[firm.id]} onClick={() => setExpanded(current => ({ ...current, [firm.id]: !current[firm.id] }))}><span className="payout-firm-chevron">{expanded[firm.id] ? <ChevronDown size={17}/> : <ChevronRight size={17}/>}</span><span className="payout-firm-title"><strong>{firm.name}</strong><small>{rows.accounts.length} account{rows.accounts.length === 1 ? '' : 's'} · {rows.payouts.filter(item => item.status === 'received').length} received</small></span><span className="payout-firm-totals">{summary.length ? summary.map(row => <strong key={row.currency}>{formatLedgerAmount(row.amount, row.currency)}</strong>) : <strong>—</strong>}</span></button>
          <div className="payout-firm-actions"><button type="button" className="outline-button firm-rename-trigger" aria-label={`Edit ${firm.name} name`} onClick={() => { setFirmEdit({ id: firm.id, name: firm.name }); setFirmEditError(''); }}><Pencil size={13}/><span>Edit name</span></button><button type="button" className="outline-button" onClick={() => { setExpanded(current => ({ ...current, [firm.id]: true })); setForm({ kind: 'payout', firmId: firm.id }); }}><Plus size={14}/> Payout</button><button type="button" className="outline-button" onClick={() => { setExpanded(current => ({ ...current, [firm.id]: true })); setForm({ kind: 'expense', firmId: firm.id }); }}><Plus size={14}/> Expense</button></div>
        </div>
        {firmEdit?.id === firm.id && <form className="firm-rename-form" onSubmit={saveFirmName}><label>Firm display name<input autoFocus required maxLength="80" value={firmEdit.name} onChange={event => { setFirmEdit(current => ({ ...current, name: event.target.value })); setFirmEditError(''); }}/></label><button type="submit" className="gold-button">Save name</button><button type="button" className="text-link" onClick={() => { setFirmEdit(null); setFirmEditError(''); }}>Cancel</button>{firmEditError && <p role="alert">{firmEditError}</p>}</form>}
        {(expanded[firm.id] || firmForm) && <div className="payout-firm-detail">
          <div className="payout-account-block"><div className="ledger-section-heading"><strong>Accounts</strong><button type="button" className="text-link" onClick={() => setAccountDraft(current => current?.firmId === firm.id ? null : { firmId: firm.id, label: '', kind: 'funded' })}><Plus size={13}/> Add account</button></div>
            {rows.accounts.length ? <div className="payout-account-list">{rows.accounts.map(account => <span key={account.id}><b>{account.label}</b><small>{account.kind} · {account.status}</small></span>)}</div> : <p className="ledger-empty-inline">No accounts added under this firm.</p>}
            {!!rows.accountTotals.length && <div className="payout-account-totals"><strong>Recorded by account</strong>{rows.accountTotals.map(account => <div key={`${account.currency}-${account.name}`}><span>{account.name} · {account.currency}</span><span>Received {formatLedgerAmount(account.received, account.currency)}</span><span>Expenses {formatLedgerAmount(account.expenses, account.currency)}</span><b>Net {formatLedgerAmount(account.net, account.currency)}</b></div>)}</div>}
            {accountDraft?.firmId === firm.id && <form className="ledger-account-form" onSubmit={event => saveAccount(event, firm)}><input aria-label="Account label" required maxLength="80" placeholder="Account label" value={accountDraft.label} onChange={event => setAccountDraft(current => ({ ...current, label: event.target.value }))}/><select aria-label="Account type" value={accountDraft.kind} onChange={event => setAccountDraft(current => ({ ...current, kind: event.target.value }))}><option value="funded">Funded</option><option value="evaluation">Evaluation</option></select><button className="gold-button" type="submit">Save account</button></form>}
          </div>
          {firmForm && <LedgerForm key={`${form.kind}-${form.record?.id || firm.id}`} kind={form.kind} firm={firm} firms={firms} accounts={ledger.accounts} initial={form.record} onCancel={() => setForm(null)} onSave={record => saveRecord(form.kind, record)}/>}
          <details className="payout-history-details"><summary><ReceiptText size={15}/> Payout history <span>{rows.payouts.length}</span></summary>{renderRows(rows.payouts, 'payout')}</details>
          <details className="payout-history-details"><summary><Archive size={15}/> Expense history <span>{rows.expenses.length}</span></summary>{renderRows(rows.expenses, 'expense')}</details>
        </div>}
      </article>;
    })}

      {(unassignedPayouts.length || unassignedExpenses.length) > 0 && <article className="payout-firm-card legacy-unassigned"><div className="payout-firm-heading"><button type="button" className="payout-firm-toggle" aria-expanded={!!expanded.unassigned} onClick={() => setExpanded(current => ({ ...current, unassigned: !current.unassigned }))}><span className="payout-firm-chevron">{expanded.unassigned ? <ChevronDown size={17}/> : <ChevronRight size={17}/>}</span><span className="payout-firm-title"><strong>Unassigned legacy records</strong><small>Original account labels are preserved; firm ownership was not present in the saved record.</small></span><span className="payout-firm-totals">{amountRows(unassignedPayouts.filter(item => item.status === 'received')).map(row => <strong key={row.currency}>{formatLedgerAmount(row.amount, row.currency)}</strong>)}</span></button><div className="payout-firm-actions"><button type="button" className="outline-button" onClick={() => { setExpanded(current => ({ ...current, unassigned: true })); setForm({ kind: 'payout', firmId: '' }); }}><Plus size={14}/> Payout</button><button type="button" className="outline-button" onClick={() => { setExpanded(current => ({ ...current, unassigned: true })); setForm({ kind: 'expense', firmId: '' }); }}><Plus size={14}/> Expense</button></div></div>
        {expanded.unassigned && <div className="payout-firm-detail">{form && !form.firmId && <LedgerForm key={`${form.kind}-${form.record?.id || 'unassigned'}`} kind={form.kind} firms={firms} accounts={ledger.accounts} initial={form.record} onCancel={() => setForm(null)} onSave={record => saveRecord(form.kind, record)}/>}<details className="payout-history-details" open><summary><ReceiptText size={15}/> Payout history <span>{unassignedPayouts.length}</span></summary>{renderRows(unassignedPayouts, 'payout')}</details><details className="payout-history-details"><summary><Archive size={15}/> Expense history <span>{unassignedExpenses.length}</span></summary>{renderRows(unassignedExpenses, 'expense')}</details></div>}
      </article>}
    </div>

    {!!analytics.currencies.length && <div className="ledger-analytics-grid"><section className="ledger-analytics-block"><div className="ledger-section-heading"><strong>Automatic analytics</strong><small>Only comparable amounts are grouped</small></div>{analytics.currencies.map(item => <div className="ledger-currency-analysis" key={item.currency}><h3>{item.currency}</h3><div><span>Lifetime received<strong>{formatLedgerAmount(item.totalReceived, item.currency)}</strong></span><span>This month<strong>{formatLedgerAmount(item.monthReceived, item.currency)}</strong></span><span>This year<strong>{formatLedgerAmount(item.yearReceived, item.currency)}</strong></span><span>Payout count<strong>{item.payoutCount}</strong></span><span>Average payout<strong>{formatLedgerAmount(item.averagePayout, item.currency)}</strong></span><span>Largest payout<strong>{formatLedgerAmount(item.largestPayout, item.currency)}</strong></span><span>Expenses<strong>{formatLedgerAmount(item.totalExpenses, item.currency)}</strong></span><span>Actual net<strong>{formatLedgerAmount(item.net, item.currency)}</strong></span></div></div>)}</section>
      <section className="ledger-analytics-block"><div className="ledger-section-heading"><strong>Monthly payout history</strong><small>Received amounts and cumulative growth</small></div>{analytics.currencies.map(item => <div className="ledger-month-history" key={item.currency}><h3>{item.currency}</h3>{item.monthlyHistory.length ? item.monthlyHistory.slice(-12).reverse().map(month => <div key={month.month}><span>{month.month}</span><span>Received {formatLedgerAmount(month.received, item.currency)}</span><span>Expenses {formatLedgerAmount(month.expenses, item.currency)}</span><strong>Running total {formatLedgerAmount(month.cumulativeReceived, item.currency)}</strong></div>) : <p className="ledger-empty-inline">No dated received transactions yet.</p>}</div>)}
        {analytics.currencies.map(item => item.byFirm.length > 0 && <div className="ledger-firm-comparison" key={`${item.currency}-firms`}><strong>Firm comparison · {item.currency}</strong>{item.byFirm.map(firm => <div key={firm.id}><span>{firm.name}</span><span>Received {formatLedgerAmount(firm.received, item.currency)}</span><span>Expenses {formatLedgerAmount(firm.expenses, item.currency)}</span><b>Net {formatLedgerAmount(firm.net, item.currency)}</b></div>)}</div>)}</section></div>}
    <div className="ledger-all-history"><details className="payout-history-details"><summary><ReceiptText size={15}/> All transaction history <span>{analytics.totalTransactions}</span></summary><div className="ledger-all-rows"><h3>Payouts</h3>{renderRows(ledger.payouts, 'payout')}<h3>Expenses</h3>{renderRows(ledger.expenses, 'expense')}</div></details></div>
    <small className="ledger-disclaimer">Records only. No money is transferred. Pending payouts are excluded from received totals and net income. Different currencies are never combined.</small>
  </section>;
}
