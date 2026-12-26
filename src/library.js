export const books = [
  ['48-laws', 'The 48 Laws of Power', 'Robert Greene', '9780140280197'],
  ['human-nature', 'The Laws of Human Nature', 'Robert Greene', '9780525428145'],
  ['mastery', 'Mastery', 'Robert Greene', '9780670024964'],
  ['psychology-money', 'The Psychology of Money', 'Morgan Housel', '9780857197689'],
  ['babylon', 'The Richest Man in Babylon', 'George S. Clason', '9780451205360'],
  ['intelligent-investor', 'The Intelligent Investor', 'Benjamin Graham', '9780060555665'],
  ['atomic-habits', 'Atomic Habits', 'James Clear', '9780735211292'],
  ['deep-work', 'Deep Work', 'Cal Newport', '9781455586691'],
  ['thinking', 'Thinking, Fast and Slow', 'Daniel Kahneman', '9780374533557'],
  ['meditations', 'Meditations', 'Marcus Aurelius', '9780812968255'],
  ['alexander', 'Alexander the Great', 'Philip Freeman', '9781416592808'],
  ['meaning', "Man's Search for Meaning", 'Viktor Frankl', '9780807014271'],
];
export const archetypes = [
  { id: 'escanor', name: 'Escanor', source: 'The Seven Deadly Sins · The One', label: 'The solar sovereign', icon: 'sun',
    description: 'Confidence and self-belief, expressed through an unmistakable sense of presence.' },
  { id: 'aomine', name: 'Daiki Aomine', source: 'Kuroko no Basket', label: 'The independent ace', icon: 'bolt',
    description: 'Independence and competitive instinct, with the courage to trust an individual style.' },
  { id: 'ayanokoji', name: 'Kiyotaka Ayanokoji', source: 'Classroom of the Elite', label: 'The quiet strategist', icon: 'eye',
    description: 'Strategic thinking and psychological intelligence, anchored in observation and restraint.' },
  { id: 'anakin', name: 'Anakin Skywalker', source: 'Star Wars · The Chosen One', label: 'The untempered potential', icon: 'star',
    description: 'Exceptional potential, determination and courage, alongside the need to master emotion.' },
];
export const readingState = (model, id) => model.reading?.[id] || { status: 'unread', progress: null, notes: '' };
export function toggleBook(book) {
  return book.status === 'completed'
    ? { ...book, status: 'unread', progress: null }
    : { ...book, status: 'completed', progress: 100 };
}
export function normalizeReading(status, progress, notes) {
  const number = progress === '' || progress == null ? null : Number(progress);
  return { status, progress: status === 'completed' ? 100 : status === 'unread' ? null : number, notes: notes || '' };
}
