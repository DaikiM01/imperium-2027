import React from 'react';
import { ArrowUpRight, Sun, Zap, Eye, Star, Pencil, Plus, BookOpen, Volume2, VolumeX, Radio, FlaskConical } from 'lucide-react';
import { books, archetypes, readingState, toggleBook } from './library';
import { Action, PageTitle, SectionHeading, Empty } from './Views';
import { Laurel, MedicalMark, Ouroboros } from './ImperialArt';

const emblems = { sun: Sun, bolt: Zap, eye: Eye, star: Star };
export function WolfMark({ size = 36 }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M7 5l13 9 4-2 4 2L41 5l-3 19-5 8-9 12-9-12-5-8Z M7 5l9 17 8 5 8-5 9-17 M16 22l-2 7 10 6 10-6-2-7 M20 33l4 3 4-3 M24 36v8"/>
    <path d="m15 24 5 2m13-2-5 2" strokeWidth="2.5"/>
  </svg>;
}
export function DashboardQuote() {
  return <div className="imperium-quote"><span aria-hidden="true"/><blockquote>“Three things cannot be long hidden: the sun, the moon, and the truth.”</blockquote><span aria-hidden="true"/></div>;
}
export function ArchetypeCard({ character, image, onEdit }) {
  const Icon = emblems[character.icon];
  return <article className="archetype-card">
    <div className={'archetype-portrait ' + character.id}>
      {image?.picture ? <img src={image.picture} alt={'User supplied portrait of ' + character.name}/> :
        <div className="portrait-placeholder"><div className="portrait-rings"/><Icon size={54} strokeWidth={1}/><span>PORTRAIT PLACEHOLDER</span></div>}
    </div>
    <div className="archetype-body"><div className="eyebrow">{character.label}</div><h3>{character.name}</h3>
      <small>{character.source}</small><p>{character.description}</p>
      {image?.credit && <small className="image-credit">Image: {image.credit}</small>}
      {onEdit && <Action onClick={onEdit}><Pencil size={14}/> {image?.picture ? 'Edit portrait' : 'Add portrait'}</Action>}
    </div>
  </article>;
}
export function ArchetypesView({ model, open, inspiration }) {
  const collection = <div className="archetype-grid">{archetypes.map(c => <ArchetypeCard key={c.id} character={c} image={model.archetypeImages?.[c.id]} onEdit={() => open('archetype', c.id)}/>)}</div>;
  return <><PageTitle kicker="PERSONAL INSPIRATIONS" title="THE ARCHETYPES">Explore perspectives on confidence, strategy and self mastery. Add portraits you have permission to use.</PageTitle>
    {inspiration || collection}
    {inspiration && <details className="archetype-archive"><summary>Original portrait collection</summary>{collection}</details>}
    <section className="panel content-section"><div className="eyebrow">CLASSICAL SYMBOLS</div>
      <div className="symbol-row"><span><WolfMark/> Wolf</span><span><Laurel/> Laurel wreath</span><span><Ouroboros/> Ouroboros</span><span><MedicalMark/> Rod of Asclepius</span></div>
    </section>
  </>;
}
export function LibraryView({ model, open, updateBook }) {
  const completed = books.filter(([id]) => readingState(model, id).status === 'completed').length;
  return <><PageTitle kicker="READING CHALLENGE" title="THE LIBRARY — 12 BOOKS FOR 2027">Track each book at your own pace. Progress and notes are saved on this device.</PageTitle>
    <div className="library-progress"><BookOpen size={21}/><strong>{completed} / 12 completed</strong><div className="progress-track"><i style={{ width: completed / 12 * 100 + '%' }}/></div></div>
    <div className="library-grid">{books.map(([id, title, author, isbn], i) => {
      const state = readingState(model, id);
      return <article className="book-card" key={id}>
        <a className="book-cover" href={'https://openlibrary.org/isbn/' + isbn} target="_blank" rel="noreferrer" aria-label={'Open Library edition of ' + title}>
          <img src={'/images/book-' + id + '.jpg'} alt={'Cover of ' + title} loading="lazy"/>
        </a>
        <div className="book-info"><div className="eyebrow">VOLUME {String(i + 1).padStart(2, '0')}</div><h3>{title}</h3><p>{author}</p>
          <label className="book-status">Status<select value={state.status} onChange={e => updateBook(id, {
            ...state, status: e.target.value, progress: e.target.value === 'completed' ? 100 : e.target.value === 'unread' ? null : state.progress === 100 ? null : state.progress,
          })}><option value="unread">Unread</option><option value="reading">Currently reading</option><option value="completed">Completed</option></select></label>
          <div className="book-actions"><label className="completion-check"><input type="checkbox" checked={state.status === 'completed'} onChange={() => updateBook(id, toggleBook(state))}/> Completed</label>
            <button className="small-icon" aria-label={'Edit reading progress for ' + title} onClick={() => open('book', id)}><Pencil size={14}/></button></div>
          {state.progress !== null && <small className="reading-percent">{state.progress}% read</small>}
          {state.notes && <p className="book-notes">{state.notes}</p>}
        </div>
      </article>;
    })}</div>
    <p className="source-note">Covers: <a href="https://openlibrary.org/dev/docs/api/covers" target="_blank" rel="noreferrer">Open Library</a> · Edition links open in a new tab.</p>
  </>;
}
const teslaSources = {
  museum: 'https://tesla-museum.org/en/extraordinary-world/induction-motor/',
  memoir: 'https://www.worldradiohistory.com/Archive-Electrical-Experimenter/EE-1919-02.pdf#page=18',
  portrait: 'https://commons.wikimedia.org/wiki/File:Tesla_circa_1890.jpeg',
};
export function TeslaView({ model, open }) {
  return <><PageTitle kicker="SCIENTIFIC LEGACY" title="THE MIND OF TESLA">Independent thinking, curiosity and experimentation.</PageTitle>
    <section className="tesla-intro panel"><div className="tesla-portrait"><img src="/images/tesla.jpg" alt="Nikola Tesla photographed circa 1890"/>
      <a href={teslaSources.portrait} target="_blank" rel="noreferrer">Napoleon Sarony · c. 1890 · Public domain</a></div>
      <div><div className="eyebrow">1856 — 1943</div><h2>Nikola Tesla</h2>
        <p>Born in Smiljan, then in the Austrian Empire, Tesla trained in Europe and moved to New York in 1884. His work on polyphase alternating current and rotating magnetic fields helped shape electric power systems.</p>
        <p>His high-frequency experiments and remote-controlled boat illustrate a career of ambitious ideas and practical demonstrations. Some later proposals remained unproven.</p>
        <a className="source-note" href={teslaSources.museum} target="_blank" rel="noreferrer">Nikola Tesla Museum · Research and legacy <ArrowUpRight size={13}/></a>
      </div>
    </section>
    <div className="tracker-grid content-section">
      {[['Rotating magnetic field','His induction motor demonstrated a practical application of polyphase currents.','https://tesla-museum.org/en/qr-en/exhibit-045/'],
        ['High-frequency research','The resonant transformer became known as the Tesla coil.','https://tesla-museum.org/en/qr-en/exhibit-011/'],
        ['Remote control','His 1898 radio-controlled boat demonstrated remote operation.','https://tesla-museum.org/en/qr-en/exhibit-049/']].map(([title, text, url]) =>
        <article className="tracker-card" key={title}><FlaskConical size={22}/><h3>{title}</h3><p>{text}</p><a className="source-note" href={url} target="_blank" rel="noreferrer">Museum source ↗</a></article>)}
    </div>
    <section className="content-section"><SectionHeading eyebrow="PRIMARY SOURCE" title="Tesla in his own words"/>
      <div className="quote-grid">{['The progressive development of man is vitally dependent on invention.', 'My mother was an inventor of the first order'].map(q =>
        <article className="quote-card" key={q}><blockquote>“{q}”</blockquote><p>Nikola Tesla, <a href={teslaSources.memoir} target="_blank" rel="noreferrer">My Inventions, 1919</a></p></article>)}</div>
    </section>
    <section className="panel content-section"><div className="eyebrow">READING RECOMMENDATION</div><h2>My Inventions: The Autobiography of Nikola Tesla</h2>
      <p>Read the 1919 autobiographical essays as a historical account of his methods and ideas.</p><a href={teslaSources.memoir} target="_blank" rel="noreferrer">Read the original first installment ↗</a>
    </section>
    <section className="content-section"><SectionHeading eyebrow="YOUR RESEARCH" title="Ideas & personal notes" action={<Action onClick={() => open('tesla-note')}><Plus size={15}/> Add note</Action>}/>
      {!model.teslaNotes?.length && <Empty>Record an idea, question or reflection in your own words.</Empty>}
      <div className="entry-list">{(model.teslaNotes || []).map(n => <article className="entry-card" key={n.id}><div className="tracker-top"><span className="eyebrow">{n.kind} · {n.date}</span>
        <button className="small-icon" aria-label="Edit Tesla note" onClick={() => open('tesla-note', n.id)}><Pencil size={15}/></button></div><h3>{n.title}</h3><p>{n.text}</p></article>)}</div>
    </section>
  </>;
}
export function AtmosphereView({ model, update }) {
  const settings = model.atmosphere || { volume: 60, muted: true };
  return <><PageTitle kicker="FUTURE MODULE" title="Atmosphere">Coming soon · Sound settings are ready for a future audio library.</PageTitle>
    <section className="panel atmosphere-panel"><Radio size={30}/><h2>Listening environment</h2>
      <p>No audio is loaded or played automatically. These preferences are saved locally.</p>
      <label className="volume-control"><Volume2 size={18}/> Volume <input type="range" min="0" max="100" value={settings.volume} onChange={e => update({ ...settings, volume: Number(e.target.value) })}/> {settings.volume}%</label>
      <button className="outline-button" onClick={() => update({ ...settings, muted: !settings.muted })} aria-pressed={settings.muted}>{settings.muted ? <VolumeX size={16}/> : <Volume2 size={16}/>} {settings.muted ? 'Globally muted' : 'Global mute off'}</button>
    </section>
    <div className="tracker-grid content-section">{['Motivational sound effects','Instrumental music','Orchestral focus','Journaling ambience'].map(label =>
      <article className="tracker-card" key={label}><div className="eyebrow">COMING SOON</div><h3>{label}</h3></article>)}</div>
  </>;
}
