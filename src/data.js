export const pillars = [
  { id: 'finance', name: 'Financial dominance', short: 'Finance', icon: 'coins', motto: 'Build income with discipline.', goals: [
    ['first-month', 'First $10k month', 10000, 'USD', 'Monthly income target'],
    ['fifty-month', '$50k month', 50000, 'USD', 'Future monthly income ambition'],
    ['profitability', 'Consistent trading profitability', null, 'months', 'Track profitable months over time'],
    ['freedom', 'Financial freedom', null, 'milestones', 'Define your own independence milestones'],
  ] },
  { id: 'wealth', name: 'Wealth and freedom', short: 'Wealth', icon: 'vault', motto: 'Build a foundation of your own.', goals: [
    ['debt', 'French bank debt repayment', 25000, 'USD', 'Approximate repayment plan; enter actual amounts repaid'],
    ['savings', 'Personal savings', null, 'USD', 'Savings held separately from trading results'],
    ['apartment', 'Cayman Islands apartment', null, 'USD', 'Down payment savings target'],
    ['summer', 'Summer independence', null, 'USD', 'Reserve to cover summer without employment'],
  ] },
  { id: 'family', name: 'Family and rewards', short: 'Family', icon: 'heart', motto: 'Share the rewards with family.', goals: [
    ['gifts', 'Gifts for family', null, 'USD', 'Parents and little brother'],
    ['vacation', 'Family vacation', null, 'USD', 'Vacation fund'],
    ['car', 'Sports car or supercar', null, 'USD', 'Long term purchase fund'],
  ] },
  { id: 'medical', name: 'Medical future', short: 'Medicine', icon: 'medical', motto: 'Prepare for the work ahead.', goals: [
    ['school', 'Medical school preparation', null, 'milestones', 'Caribbean medical school preparation'],
    ['tuition', 'Medical school funding', 200000, 'USD', 'Approximate future expenses; adjust your estimate'],
    ['academics', 'Academic excellence', null, 'milestones', 'Define academic milestones'],
  ] },
  { id: 'physical', name: 'Physical excellence', short: 'Physical', icon: 'activity', motto: 'Care for the foundation.', goals: [
    ['gym', 'Consistent gym routine', null, 'sessions', 'Track completed sessions'],
    ['nutrition', 'Healthy nutrition', null, 'days', 'Track days of your chosen routine'],
    ['care', 'Skincare and haircare', null, 'days', 'Track routine days'],
    ['sleep', 'Sleep and daily routine', null, 'days', 'Track days meeting your routine'],
  ] },
  { id: 'mental', name: 'Mental mastery', short: 'Mental', icon: 'mind', motto: 'Master your attention and response.', goals: [
    ['trading-journal', 'Daily trading journal', null, 'days', 'Record trading decisions and lessons'],
    ['personal-journal', 'Daily personal journal', null, 'days', 'Reflect regularly'],
    ['reading', 'Consistent reading', null, 'books', 'Track books or choose another unit'],
    ['psychology', 'Study psychology', null, 'sessions', 'Track study sessions'],
    ['discipline', 'Discipline and emotional control', null, 'days', 'Define and track your practice'],
  ] },
];

export const quotes = [
  ['Cogito, ergo sum.', 'I think, therefore I am.'],
  ['Veni, vidi, vici.', 'I came, I saw, I conquered.'],
  ['Audentes fortuna iuvat.', 'Fortune favors the bold.'],
  ['Aut inveniam aut faciam.', 'I will find a way or make one.'],
  ['Damnatio memoriae.', 'The condemnation of memory.'],
  ['Three things cannot be hidden for long: the sun, the moon and the truth.', 'A reflection on truth.'],
  ["Only one rule: when the lion's hungry, he eats.", 'A reminder of resolve.'],
  ['The lion may be stronger, but you cannot subdue a wolf.', 'A reminder of independence.'],
];

export const initialGoals = Object.fromEntries(pillars.flatMap(p =>
  p.goals.map(([id, title, target, unit]) => [id, { title, target, current: null, unit, deadline: '' }])
));
export const initialHabits = [
  ['gym', 'Gym or movement'], ['nutrition', 'Nutrition'], ['care', 'Skincare and haircare'],
  ['sleep', 'Sleep routine'], ['trading', 'Trading journal'], ['personal', 'Personal journal'],
  ['reading', 'Read'], ['psychology', 'Study psychology'], ['discipline', 'Emotional discipline'],
].map(([id, label]) => ({ id, label }));

export function dayKey(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}
export function shiftDay(key, amount) {
  const date = new Date(key + 'T12:00:00');
  date.setDate(date.getDate() + amount);
  return dayKey(date);
}
export function periodKey(type, key = dayKey()) {
  if (type === 'monthly') return key.slice(0, 7);
  const date = new Date(key + 'T12:00:00');
  return shiftDay(key, -((date.getDay() + 6) % 7));
}
export function streak(history, habitId) {
  const qualifies = key => habitId
    ? (history[key] || []).includes(habitId)
    : (history[key] || []).length > 0;
  let day = dayKey();
  if (!qualifies(day)) day = shiftDay(day, -1);
  let count = 0;
  while (qualifies(day)) { count++; day = shiftDay(day, -1); }
  return count;
}
export const formatMoney = value => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 2,
}).format(value);
export function goalProgress(goal) {
  return goal && goal.current !== null && goal.target > 0
    ? Math.min(100, Math.max(0, Math.floor(goal.current / goal.target * 100))) : null;
}
