import React, { useState } from 'react';
import { Download, Shield, Sparkles } from 'lucide-react';

const esc = value => String(value || '').replace(/[&<>"']/g, character => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' })[character]);

export function makeImperialWallpaperSvg(identity = 'sequence', variation = 'home', { image = '', code = '' } = {}) {
  const isLock = variation === 'lock';
  const centerY = isLock ? 1320 : 1090;
  const emblem = identity === 'monarch'
    ? '<g transform="translate(480 1050) scale(3.4)" fill="none" stroke="#d5b36d" stroke-width="2.4" stroke-linejoin="round"><path d="M4 2 23 15 30 12 37 15 56 2 51 29 43 41 30 53 17 41 9 29Z M4 2 17 26 30 33 43 26 56 2 M17 26 15 34 30 44 45 34 43 26 M25 41 30 45 35 41 M30 45v8"/><path d="m17 28 8 3m18-3-8 3" stroke-width="3.2"/></g>'
    : identity === 'phoenix'
      ? '<g transform="translate(478 1010) scale(2.8)" fill="none" stroke="#dfaa70" stroke-width="2.1" stroke-linejoin="round"><path d="M40 70Q30 52 20 41L5 10Q27 19 37 42Q32 25 17 17 M40 70Q50 52 60 41L75 10Q53 19 43 42Q48 25 63 17 M40 70Q30 47 40 30Q50 47 40 70Z M40 30l-5-7 5-11 5 11-5 7 M13 24l17 22 M67 24L50 46 M24 48l10 12 M56 48L46 60"/></g>'
      : '<g fill="none" stroke="#c5a059" stroke-width="3"><circle cx="589.5" cy="' + centerY + '" r="266"/><circle cx="589.5" cy="' + centerY + '" r="235" stroke-dasharray="2 13"/><circle cx="589.5" cy="' + centerY + '" r="202" stroke-opacity=".58"/><path d="M589.5 ' + (centerY - 174) + ' 423 ' + (centerY + 114) + 'h333Z" stroke-width="3.4"/><circle cx="589.5" cy="' + (centerY - 174) + '" r="28"/><circle cx="423" cy="' + (centerY + 114) + '" r="28"/><circle cx="756" cy="' + (centerY + 114) + '" r="28"/><path d="M527 ' + (centerY - 25) + 'h125v12h-56v105h56v12H527v-12h56v-105h-56Z" fill="#f0dfb7" stroke="none"/><g fill="#e5cc91" stroke="none" font-family="Georgia,serif" font-size="34" text-anchor="middle"><text x="589.5" y="' + (centerY - 162) + '">3</text><text x="423" y="' + (centerY + 126) + '">6</text><text x="756" y="' + (centerY + 126) + '">9</text></g></g>';
  const labels = identity === 'monarch' ? 'THE CHOSEN ONE · WOLF' : identity === 'phoenix' ? 'THE PHOENIX' : 'THE SEQUENCE · 369';
  const backdrop = image && image.startsWith('data:image/')
    ? `<image href="${esc(image)}" x="0" y="0" width="1179" height="2556" preserveAspectRatio="xMidYMid slice"/>`
    : '';
  const personalCode = String(code || '').trim().slice(0, 140);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1179" height="2556" viewBox="0 0 1179 2556"><defs><radialGradient id="bg"><stop stop-color="#17202b"/><stop offset=".58" stop-color="#090b10"/><stop offset="1" stop-color="#030405"/></radialGradient><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#030405" stop-opacity=".08"/><stop offset=".48" stop-color="#030405" stop-opacity=".12"/><stop offset="1" stop-color="#030405" stop-opacity=".96"/></linearGradient></defs><rect width="1179" height="2556" fill="url(#bg)"/>${backdrop}<rect width="1179" height="2556" fill="#030405" fill-opacity=".5"/><rect width="1179" height="2556" fill="url(#fade)"/><g fill="#c8b278" opacity=".18">${Array.from({length:34},(_,i)=>`<circle cx="${58+(i*173)%1065}" cy="${280+(i*281)%1980}" r="${i%5===0?2.3:1.2}"/>`).join('')}</g><g fill="none" stroke="#b29355" opacity=".14"><circle cx="589.5" cy="${centerY}" r="330"/><circle cx="589.5" cy="${centerY}" r="366"/><path d="M0 ${centerY-250}H1179M0 ${centerY+250}H1179"/></g>${identity === 'custom' ? '<g fill="none" stroke="#c5a059" stroke-width="3"><circle cx="589.5" cy="' + centerY + '" r="238"/><circle cx="589.5" cy="' + centerY + '" r="210" stroke-dasharray="2 12"/><path d="M589.5 ' + (centerY-168) + ' 429 ' + (centerY+110) + 'h321Z"/><path d="M532 ' + (centerY-20) + 'h115v12h-51v100h51v12H532v-12h51v-100h-51Z" fill="#e5cc91"/></g>' : emblem}<text x="589.5" y="${centerY+330}" text-anchor="middle" fill="#ddc68e" font-family="Georgia,serif" font-size="29" letter-spacing="8">${labels}</text>${personalCode ? `<text x="589.5" y="${centerY+390}" text-anchor="middle" fill="#e8dec7" font-family="Georgia,serif" font-size="24">${esc(personalCode)}</text>` : ''}<text x="589.5" y="2300" text-anchor="middle" fill="#a18d5c" font-family="Georgia,serif" font-size="24" letter-spacing="9">IMPERIUM · MMXXVII</text></svg>`;
}

async function downloadPng(svg, filename) {
  const source = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const image = new Image();
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('This browser could not prepare the wallpaper image.')); image.src = source; });
    const canvas = document.createElement('canvas'); canvas.width = 1179; canvas.height = 2556;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not create a high-resolution wallpaper image.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Wallpaper export did not finish.')), 'image/png'));
    const url = URL.createObjectURL(png), link = document.createElement('a');
    link.href = url; link.download = filename; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } finally { URL.revokeObjectURL(source); }
}

const variants = [
  { id:'sequence', name:'The Sequence 369', icon:Sparkles, description:'Imperial I · concentric geometry' },
  { id:'monarch', name:'Monarch · Wolf', icon:Shield, description:'Approved Chosen One identity' },
  { id:'phoenix', name:'Phoenix', icon:Sparkles, description:'Rebirth · resilience · evolution' },
];

export function ImperialWallpaperGallery({ gallery = [] }) {
  const [imageId, setImageId] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  const selectedImage = gallery.find(item => item.id === imageId && String(item.image || '').startsWith('data:image/'));
  async function download(identity, variation) {
    setMessage('Preparing a 1179 × 2556 PNG on this device…');
    try {
      await downloadPng(makeImperialWallpaperSvg(identity, variation), `imperium-${identity}-${variation}.png`);
      setMessage(`${identity} ${variation} wallpaper downloaded. You can choose it in iPhone Settings.`);
    } catch (error) { setMessage(error?.message || 'The wallpaper could not be downloaded.'); }
  }
  async function downloadCustom(variation) {
    setMessage('Preparing your private personalized wallpaper on this device…');
    try {
      await downloadPng(makeImperialWallpaperSvg('custom', variation, { image:selectedImage?.image || '', code }), `imperium-personal-${variation}.png`);
      setMessage('Personalized wallpaper downloaded. The selected image was processed on this device and was not uploaded.');
    } catch (error) { setMessage(error?.message || 'The personalized wallpaper could not be downloaded.'); }
  }
  return <section className="panel imperial-wallpaper-gallery"><div className="eyebrow">IMPERIAL WALLPAPERS</div><h2>Downloadable iPhone wallpapers</h2>
    <p>High-resolution PNGs are generated in your browser. Choose the downloaded image in iPhone Settings; IMPERIUM cannot set the system wallpaper automatically.</p>
    <div className="imperial-wallpaper-grid">{variants.map(variant => <article key={variant.id} className="imperial-wallpaper-card"><div className={`imperial-wallpaper-art ${variant.id}`} aria-hidden="true"><variant.icon size={26}/><strong>{variant.name}</strong></div>
      <div><h3>{variant.name}</h3><p>{variant.description}</p></div><div className="imperial-wallpaper-actions"><button type="button" className="outline-button" onClick={() => download(variant.id,'lock')}><Download size={14}/> Lock Screen</button><button type="button" className="outline-button" onClick={() => download(variant.id,'home')}><Download size={14}/> Home Screen</button></div>
    </article>)}</div>
    <details className="imperial-wallpaper-custom"><summary>Make a personalized wallpaper</summary><p>Your private uploaded image stays in this account. The export is created locally on this device.</p>
      <label className="personal-field">Use an uploaded personal image<select value={imageId} onChange={event => setImageId(event.target.value)}><option value="">No personal image · emblem only</option>{gallery.filter(item => String(item.image || '').startsWith('data:image/')).map(item => <option value={item.id} key={item.id}>{item.name || 'Uploaded image'}</option>)}</select></label>
      <label className="personal-field">Optional personal code<input value={code} maxLength={140} onChange={event => setCode(event.target.value)} placeholder="Your personal code or phrase"/></label>
      <div className="imperial-wallpaper-actions"><button type="button" className="gold-button" onClick={() => downloadCustom('lock')}><Download size={14}/> Lock Screen</button><button type="button" className="outline-button" onClick={() => downloadCustom('home')}><Download size={14}/> Home Screen</button></div>
    </details>
    {message && <p className="form-note" role="status">{message}</p>}
  </section>;
}
