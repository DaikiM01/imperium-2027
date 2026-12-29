const validCurrency = /^[A-Z]{3}$/;

const amountValue = value => {
  if (value === '' || value == null) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
};

const dateValue = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '';
const nameKey = value => String(value || '').trim().toLocaleLowerCase();
const stableId = value => `legacy-${String(value || 'record').replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 96)}`;

export function normalizeCurrency(value, fallback = 'USD') {
  const currency = String(value || fallback).trim().toUpperCase();
  // Preserve any explicit three-letter code. Unknown codes render as their code
  // and remain an isolated currency bucket instead of being silently converted.
  return validCurrency.test(currency) ? currency : fallback;
}

export function formatLedgerAmount(amount, currency = 'USD') {
  if (!Number.isFinite(Number(amount))) return '—';
  const code = normalizeCurrency(currency);
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: code, maximumFractionDigits: 2 }).format(Number(amount));
  } catch {
    return `${code} ${Number(amount).toFixed(2)}`;
  }
}

function normalizeFirm(firm = {}) {
  if (typeof firm === 'string') return { id: stableId(`firm-${firm}`), name: firm.trim(), currency: 'USD' };
  return {
    ...firm,
    id: String(firm.id || stableId(`firm-${firm.name}`)),
    name: String(firm.name || firm.label || '').trim(),
    currency: normalizeCurrency(firm.currency),
  };
}

function normalizeAccount(account = {}) {
  if (typeof account === 'string') return { id: stableId(`account-${account}`), label: account.trim(), firmId: '', kind: 'legacy', status: 'active' };
  return {
    ...account,
    id: String(account.id || stableId(`account-${account.label}`)),
    label: String(account.label || account.name || '').trim(),
    firmId: String(account.firmId || ''),
    kind: ['funded', 'evaluation', 'legacy'].includes(account.kind) ? account.kind : 'legacy',
    status: String(account.status || 'active'),
  };
}

function normalizePayout(item = {}) {
  return {
    ...item,
    id: String(item.id || stableId(`payout-${item.date}-${item.amount}`)),
    firmId: String(item.firmId || ''),
    firmName: String(item.firmName || item.firm || '').trim(),
    accountId: String(item.accountId || ''),
    accountLabel: String(item.accountLabel || item.account || '').trim(),
    amount: amountValue(item.amount),
    currency: normalizeCurrency(item.currency),
    date: dateValue(item.date),
    status: item.status === 'pending' ? 'pending' : 'received',
    reference: String(item.reference || '').trim(),
    notes: String(item.notes || '').trim(),
  };
}

function normalizeExpense(item = {}) {
  return {
    ...item,
    id: String(item.id || stableId(`expense-${item.date}-${item.amount}`)),
    firmId: String(item.firmId || ''),
    firmName: String(item.firmName || item.firm || '').trim(),
    accountId: String(item.accountId || ''),
    accountLabel: String(item.accountLabel || item.account || '').trim(),
    amount: amountValue(item.amount),
    currency: normalizeCurrency(item.currency),
    date: dateValue(item.date),
    category: String(item.category || 'Other').trim(),
    reference: String(item.reference || '').trim(),
    notes: String(item.notes || '').trim(),
  };
}

function dedupe(items) {
  const byId = new Map();
  for (const item of items) if (item.id) byId.set(item.id, item);
  return [...byId.values()];
}

function firmForName(firms, firmName) {
  const key = nameKey(firmName);
  if (!key) return '';
  return firms.find(firm => nameKey(firm.name) === key)?.id || stableId(`firm-${firmName}`);
}

function legacyEventTransactions(firms, events = []) {
  const payouts = [], expenses = [];
  (Array.isArray(events) ? events : []).forEach((event, index) => {
    if (!event || typeof event !== 'object') return;
    const firmName = String(event.firm || '').trim();
    const firmId = firmForName(firms, firmName);
    const accountLabel = String(event.account || '').trim();
    const date = dateValue(event.closed) || dateValue(event.opened);
    const baseId = event.id || `${firmName}-${accountLabel}-${index}`;
    const amount = amountValue(event.payout);
    if (amount != null && amount > 0) payouts.push(normalizePayout({
      id: stableId(`prop-event-payout-${baseId}`), legacySource: 'prop-event', legacySourceId: String(event.id || ''),
      firmId, firmName, accountLabel, amount, currency: 'USD', date, status: 'received',
      reference: '', notes: 'Imported from an existing Prop Firm account event.',
    }));
    for (const [key, label] of [['evaluationFee', 'Evaluation fee'], ['activationFee', 'Activation fee']]) {
      const fee = amountValue(event[key]);
      if (fee != null && fee > 0) expenses.push(normalizeExpense({
        id: stableId(`prop-event-${key}-${baseId}`), legacySource: 'prop-event', legacySourceId: String(event.id || ''),
        firmId, firmName, accountLabel, amount: fee, currency: 'USD', date: dateValue(event.opened) || date,
        category: label, notes: 'Imported from an existing Prop Firm account event.',
      }));
    }
  });
  return { payouts, expenses };
}

/**
 * Read a planner ledger without changing the workspace. Older per-payout records and
 * explicit amounts already stored on Prop Firm events are represented as dated legacy
 * entries until the first ledger write materializes them.
 */
export function normalizePayoutLedger(planner = {}, legacyEvents = []) {
  const source = planner && typeof planner === 'object' ? planner : {};
  const saved = source.payoutLedger && typeof source.payoutLedger === 'object' ? source.payoutLedger : {};
  const firms = dedupe((Array.isArray(saved.firms) ? saved.firms : Array.isArray(source.firms) ? source.firms : [])
    .map(normalizeFirm).filter(firm => firm.name));
  const ensureFirm = firmName => {
    const key = nameKey(firmName);
    if (!key || firms.some(firm => nameKey(firm.name) === key)) return;
    firms.push(normalizeFirm({ id: stableId(`firm-${firmName}`), name: firmName, currency: 'USD' }));
  };
  if (!saved.importedLegacy) for (const event of Array.isArray(legacyEvents) ? legacyEvents : []) ensureFirm(event?.firm);

  const accounts = dedupe((Array.isArray(saved.accounts) ? saved.accounts : [])
    .map(normalizeAccount).filter(account => account.label));
  const payouts = (Array.isArray(saved.payouts) ? saved.payouts : []).map(normalizePayout);
  const expenses = (Array.isArray(saved.expenses) ? saved.expenses : []).map(normalizeExpense);

  if (!saved.importedLegacy) {
    (Array.isArray(source.payouts) ? source.payouts : []).forEach((item, index) => {
      if (!item || typeof item !== 'object') return;
      payouts.push(normalizePayout({ ...item, id: item.id || stableId(`planner-payout-${index}`), legacySource: 'planner-payout' }));
    });
    const legacy = legacyEventTransactions(firms, legacyEvents);
    payouts.push(...legacy.payouts);
    expenses.push(...legacy.expenses);
  }

  return {
    version: 1,
    importedLegacy: saved.importedLegacy === true,
    firms,
    accounts,
    payouts: dedupe(payouts),
    expenses: dedupe(expenses),
  };
}

export function persistPayoutLedger(planner = {}, ledger = {}) {
  return { ...(planner || {}), payoutLedger: { ...ledger, version: 1, importedLegacy: true } };
}

export function addEventTransactions(ledger, event) {
  const current = normalizePayoutLedger({ payoutLedger: { ...ledger, importedLegacy: true } });
  const extra = legacyEventTransactions(current.firms, [event]);
  return { ...current, payouts: dedupe([...current.payouts, ...extra.payouts]), expenses: dedupe([...current.expenses, ...extra.expenses]) };
}

export function upsertLedgerRecord(ledger, kind, record) {
  if (!['payouts', 'expenses'].includes(kind)) return ledger;
  const normalized = kind === 'payouts' ? normalizePayout(record) : normalizeExpense(record);
  const records = Array.isArray(ledger?.[kind]) ? ledger[kind] : [];
  return { ...ledger, [kind]: dedupe([...records.filter(item => item.id !== normalized.id), normalized]) };
}

export function deleteLedgerRecord(ledger, kind, id) {
  if (!['payouts', 'expenses'].includes(kind)) return ledger;
  return { ...ledger, [kind]: (Array.isArray(ledger[kind]) ? ledger[kind] : []).filter(item => item.id !== id) };
}

/** Rename only the firm's display name and copied labels. IDs, account links,
 * transaction amounts, dates and statuses remain unchanged. A name collision
 * returns the original ledger so callers cannot merge two firms by accident. */
export function renamePayoutFirm(ledger = {}, firmId, nextName) {
  const name = String(nextName || '').trim();
  const firms = Array.isArray(ledger.firms) ? ledger.firms : [];
  const current = firms.find(firm => firm.id === firmId);
  if (!current || !name) return ledger;
  const key = nameKey(name);
  if (firms.some(firm => firm.id !== firmId && nameKey(firm.name) === key)) return ledger;
  if (current.name === name) return ledger;
  const relabel = items => (Array.isArray(items) ? items : []).map(item => item.firmId === firmId ? { ...item, firmName: name } : item);
  return { ...ledger, firms: firms.map(firm => firm.id === firmId ? { ...firm, name } : firm), payouts: relabel(ledger.payouts), expenses: relabel(ledger.expenses) };
}

const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ''));
const monthKey = value => validDate(value) ? value.slice(0, 7) : '';

export function getPayoutLedgerAnalytics(ledger = {}, now = new Date()) {
  const payouts = (Array.isArray(ledger.payouts) ? ledger.payouts : []).map(normalizePayout).filter(item => item.amount != null);
  const expenses = (Array.isArray(ledger.expenses) ? ledger.expenses : []).map(normalizeExpense).filter(item => item.amount != null);
  const currencySet = new Set([...payouts, ...expenses].map(item => item.currency));
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const thisYear = String(now.getFullYear());
  const currencies = [...currencySet].sort().map(currency => {
    const currencyPayouts = payouts.filter(item => item.currency === currency);
    const received = currencyPayouts.filter(item => item.status === 'received');
    const pending = currencyPayouts.filter(item => item.status === 'pending');
    const currencyExpenses = expenses.filter(item => item.currency === currency);
    const sum = items => items.reduce((total, item) => total + item.amount, 0);
    const dated = [
      ...received.map(item => ({ ...item, ledgerKind: 'payout' })),
      ...currencyExpenses.map(item => ({ ...item, ledgerKind: 'expense' })),
    ].filter(item => monthKey(item.date)).sort((a, b) => a.date.localeCompare(b.date));
    const monthMap = new Map();
    for (const item of dated) {
      const key = monthKey(item.date);
      const entry = monthMap.get(key) || { month: key, received: 0, expenses: 0, net: 0, cumulativeReceived: 0 };
      if (item.ledgerKind === 'expense') entry.expenses += item.amount;
      else entry.received += item.amount;
      entry.net = entry.received - entry.expenses;
      monthMap.set(key, entry);
    }
    let cumulativeReceived = 0;
    const monthlyHistory = [...monthMap.values()].sort((a, b) => a.month.localeCompare(b.month)).map(entry => {
      cumulativeReceived += entry.received;
      return { ...entry, cumulativeReceived };
    });
    const totalReceived = sum(received);
    const totalExpenses = sum(currencyExpenses);
    const byFirmMap = new Map();
    for (const item of [...received.map(entry => ({ ...entry, ledgerKind: 'payout' })), ...currencyExpenses.map(entry => ({ ...entry, ledgerKind: 'expense' }))]) {
      const key = item.firmId || `unassigned:${nameKey(item.firmName) || 'firm'}`;
      const name = ledger.firms?.find(firm => firm.id === item.firmId)?.name || item.firmName || 'Unassigned / legacy';
      const group = byFirmMap.get(key) || { id: key, name, received: 0, expenses: 0, net: 0, payouts: 0, accounts: new Map() };
      if (item.ledgerKind === 'payout') { group.received += item.amount; group.payouts += 1; }
      else group.expenses += item.amount;
      const accountName = item.accountLabel || 'Unassigned account';
      const account = group.accounts.get(accountName) || { name: accountName, received: 0, expenses: 0, net: 0, payouts: 0 };
      if (item.ledgerKind === 'payout') { account.received += item.amount; account.payouts += 1; }
      else account.expenses += item.amount;
      account.net = account.received - account.expenses;
      group.accounts.set(accountName, account);
      group.net = group.received - group.expenses;
      byFirmMap.set(key, group);
    }
    const byFirm = [...byFirmMap.values()].map(group => ({ ...group, accounts: [...group.accounts.values()] }));
    return {
      currency,
      totalReceived,
      pending: sum(pending),
      totalExpenses,
      net: totalReceived - totalExpenses,
      payoutCount: received.length,
      pendingCount: pending.length,
      averagePayout: received.length ? totalReceived / received.length : 0,
      largestPayout: received.reduce((largest, item) => Math.max(largest, item.amount), 0),
      monthReceived: sum(received.filter(item => monthKey(item.date) === thisMonth)),
      yearReceived: sum(received.filter(item => validDate(item.date) && item.date.slice(0, 4) === thisYear)),
      monthExpenses: sum(currencyExpenses.filter(item => monthKey(item.date) === thisMonth)),
      yearExpenses: sum(currencyExpenses.filter(item => validDate(item.date) && item.date.slice(0, 4) === thisYear)),
      byFirm,
      monthlyHistory,
    };
  });
  return { currencies, totalTransactions: payouts.length + expenses.length, payouts, expenses };
}
