import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Clock, ImagePlus, Trash2, Plus, Pencil, ChevronUp, ChevronDown } from 'lucide-react';
import { themes, builtInBackgrounds, backgroundSections, backgroundFor, appearanceFor, normalizeAmbientCanvas, appearanceChanged, wallpaperAppearancePresets, personalQuotes, deviceTimeZone, formatLocalTime, removeUploadedBackground, mobileNavigationChoices, setMobileNavigationDestination, moveMobileNavigation, defaultMobileNavigation, quickRecordChoices, toggleQuickRecordAction, moveQuickRecordAction, defaultQuickRecordActions, commandCenterCardChoices, normalizeCommandCenter, moveCommandCenterCard, setCommandCenterCardVisible, personalizedGreeting } from './personalization';
import { dayKey } from './data';
import { readPicture } from './storage';
import { newId } from './Editor';
import { Laurel } from './ImperialArt';
import { moveInspiration, normalizeInspirations } from './visionBoardModel.js';
import { SaveChangesButton } from './PwaFoundation.jsx';
import { ImperialWallpaperGallery } from './ImperialWallpaperGallery.jsx';
import { AureaSettings } from './Aurea.jsx';

export function PhoenixMark({size = 48}) {
  return <svg width={size} height={size} viewBox="0 0 80 80" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
    <path d="M40 70Q30 52 20 41L5 10Q27 19 37 42Q32 25 17 17 M40 70Q50 52 60 41L75 10Q53 19 43 42Q48 25 63 17 M40 70Q30 47 40 30Q50 47 40 70Z M40 30l-5-7 5-11 5 11-5 7 M13 24l17 22 M67 24L50 46 M24 48l10 12 M56 48L46 60"/>
  </svg>;
}
export function PersonalEmblem({theme, size = 48}) {
  return theme === 'phoenix' ? <PhoenixMark size={size}/> : <Laurel size={size}/>;
}
function EyeOverlay({eyes}) {
  const ref = useRef(null);
  const [size, setSize] = useState(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const image = new Image();
    let active = true;
    const measure = () => {
      if (!active || !image.naturalWidth) return;
      const w = el.clientWidth, h = el.clientHeight;
      const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
      setSize({width:image.naturalWidth*scale, height:image.naturalHeight*scale});
    };
    image.onload = measure; image.src = eyes.image;
    const observer = new ResizeObserver(measure); observer.observe(el);
    return () => { active = false; observer.disconnect(); };
  }, [eyes.image]);
  return <div ref={ref} className="eye-overlay">{size && <div className="eye-map" style={size}>
    {['left','right'].map(side => <i key={side} className="eye-pupil" style={{
      left:eyes[side+'X']+'%', top:eyes[side+'Y']+'%', width:eyes.radius+'%', aspectRatio:'1'
    }}/>)}</div>}</div>;
}
export function AmbientBackground({prefs, page, reduced}) {
  const layer = useRef(null);
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 700px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 700px)');
    const change = event => setMobile(event.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  const bg = backgroundFor(prefs, page, { mobile });
  const appearance = appearanceFor(prefs, page, { mobile });
  const workSection = ['Habits','The Forge','Trading zone','Infinite Sequence','Academy','Personal journal','Vision board'].includes(page);
  const wallpaperOpacity = appearance.adaptiveIntensity && workSection ? appearance.visibility * .5 : appearance.visibility;
  useEffect(() => {
    const el = layer.current;
    if (!el || reduced || !prefs.effects || !window.matchMedia('(pointer: fine)').matches) return;
    const move = e => {
      el.style.setProperty('--pointer-x', ((e.clientX / innerWidth - .5) * prefs.motion * .3) + 'px');
      el.style.setProperty('--pointer-y', ((e.clientY / innerHeight - .5) * prefs.motion * .3) + 'px');
      el.style.setProperty('--light-x', e.clientX + 'px');
      el.style.setProperty('--light-y', e.clientY + 'px');
      el.style.setProperty('--gaze-x', (e.clientX / innerWidth * 2 - 1).toFixed(2));
      el.style.setProperty('--gaze-y', (e.clientY / innerHeight * 2 - 1).toFixed(2));
    };
    const reset = () => { el.style.setProperty('--pointer-x','0px'); el.style.setProperty('--pointer-y','0px');
      el.style.setProperty('--gaze-x','0'); el.style.setProperty('--gaze-y','0'); };
    window.addEventListener('pointermove', move, {passive:true});
    document.addEventListener('pointerleave', reset);
    return () => { window.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', reset); reset(); };
  }, [prefs.effects, prefs.motion, reduced]);
  const gradientDirection = { left:'to left', right:'to right', top:'to bottom', bottom:'to top' }[appearance.gradientDirection];
  return <div ref={layer} className={'ambient-background ' + (prefs.effects && !reduced ? 'ambient-active' : '')} data-appearance={appearance.preset} aria-hidden="true"
    style={{'--bg-bright': appearance.brightness + '%', '--bg-contrast': appearance.contrast + '%', '--bg-blur': appearance.blur + 'px', '--bg-shade': appearance.darkness / 100, '--bg-overlay': .35,
      '--wallpaper-opacity': wallpaperOpacity / 100, '--wallpaper-fit': appearance.fit,
      '--wallpaper-x': appearance.focalX + '%', '--wallpaper-y': appearance.focalY + '%',
      '--ambient-gradient-direction': gradientDirection, '--ambient-gradient-alpha': appearance.gradientStrength / 100}}>
    <div className="ambient-image" style={{backgroundImage:'url(' + JSON.stringify(bg.image) + ')'}}>
      {!reduced && prefs.effects && prefs.eyes?.imageId === bg.id && prefs.eyes.enabled && <EyeOverlay eyes={{...prefs.eyes, image:bg.image}}/>}
    </div>
    <div className="ambient-shade"/><div className="ambient-overlay"/>
  </div>;
}
export function PersonalHome({prefs, go, model, onStartAurea}) {
  const [now, setNow] = useState(() => new Date());
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 700px)').matches);
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 700px)');
    const change = event => setIsMobile(event.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  const appearance = appearanceFor(prefs, 'Home', { mobile: isMobile });
  const greetingAlpha = appearance.preset === 'original' ? (prefs.theme === 'phoenix' ? .9 : .85) : 1 - appearance.greetingTransparency / 100;
  const greeting = personalizedGreeting(prefs, now, model.name || 'Monarch');
  const quotes = personalQuotes(prefs).selected;
  const today = dayKey(now);
  const done = model.history[today] || [];
  const next = model.habits.find(h => !done.includes(h.id));
  return <section className="personal-home" data-appearance={appearance.preset} style={{'--greeting-panel-alpha': greetingAlpha}}>
    <div className="home-orbit" aria-hidden="true"><PersonalEmblem theme={prefs.theme} size={86}/></div>
    <div className="home-content">
      <div className="system-kicker"><span/> {themes[prefs.theme].name.toUpperCase()} / PERSONAL SYSTEM</div>
      <div className="home-clock"><strong>{formatLocalTime(now, prefs.timeFormat)}</strong>
        <span>{now.toLocaleDateString(undefined, {weekday:'long', month:'long', day:'numeric', year:'numeric'})}</span></div>
      <h1 aria-live="polite">{greeting}</h1>
      <p>{themes[prefs.theme].subtitle}</p>
      <div className="home-quotes">{quotes.map(q => <blockquote key={q.id}>“{q.text}”<small>{q.credit}</small></blockquote>)}</div>
      <div className="home-actions"><button className="gold-button" onClick={() => go('Overview')}>Enter dashboard <ArrowRight size={17}/></button>
        <button className="outline-button" onClick={() => go('Habits')}>Daily priorities <ArrowUpRight size={15}/></button>
        <button className="home-aurea-link" type="button" onClick={onStartAurea}><Laurel size={15}/> AUREA · Morning ritual</button></div>
      {next && <div className="home-next"><Clock size={14}/> Next practice · {next.label}</div>}
    </div>
  </section>;
}
export function PersonalizationView({prefs, update, reduced, onSaveChanges, aurea, aureaCodes = [], audioVoice, onUpdateAurea, onPreviewAurea, onReplayAureaHistory, onRemoveAureaHistory}) {
  const [section, setSection] = useState('Home');
  const [mobileAssignment, setMobileAssignment] = useState(false);
  const [appearanceTarget, setAppearanceTarget] = useState('desktop');
  const [appearanceSection, setAppearanceSection] = useState('Home');
  const [editingSectionAppearance, setEditingSectionAppearance] = useState(false);
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState('');
  const [quoteText, setQuoteText] = useState('');
  const [credit, setCredit] = useState('');
  const all = [...builtInBackgrounds, ...prefs.gallery];
  const quotes = personalQuotes(prefs).choices;
  const canvas = normalizeAmbientCanvas(prefs.ambientCanvas, prefs);
  const appearanceScope = canvas.sameAcrossDevices ? 'desktop' : appearanceTarget;
  const appearanceOverrideKey = appearanceScope === 'mobile' ? 'mobileOverrides' : 'desktopOverrides';
  const appearance = editingSectionAppearance
    ? (canvas[appearanceOverrideKey]?.[appearanceSection] || canvas[appearanceScope])
    : canvas[appearanceScope];
  const patch = change => update(p => ({...p, ...change}));
  function patchCanvas(transform) {
    update(current => {
      const currentCanvas = normalizeAmbientCanvas(current.ambientCanvas, current);
      return { ...current, ambientCanvas: transform(currentCanvas) };
    });
  }
  function changeAppearance(change) {
    patchCanvas(currentCanvas => {
      const scope = currentCanvas.sameAcrossDevices ? 'desktop' : appearanceTarget;
      const overrideKey = scope === 'mobile' ? 'mobileOverrides' : 'desktopOverrides';
      if (editingSectionAppearance) {
        const currentValue = currentCanvas[overrideKey]?.[appearanceSection] || currentCanvas[scope];
        return { ...currentCanvas, [overrideKey]: { ...currentCanvas[overrideKey], [appearanceSection]: appearanceChanged(currentValue, change) } };
      }
      return { ...currentCanvas, [scope]: appearanceChanged(currentCanvas[scope], change) };
    });
  }
  function resetAppearance(inherit = false) {
    patchCanvas(currentCanvas => {
      const scope = currentCanvas.sameAcrossDevices ? 'desktop' : appearanceTarget;
      const overrideKey = scope === 'mobile' ? 'mobileOverrides' : 'desktopOverrides';
      if (editingSectionAppearance) {
        const next = { ...currentCanvas[overrideKey] };
        if (inherit) delete next[appearanceSection];
        else next[appearanceSection] = appearanceChanged(next[appearanceSection] || currentCanvas[scope], { preset:'original' });
        return { ...currentCanvas, [overrideKey]: next };
      }
      return { ...currentCanvas, [scope]: appearanceChanged(currentCanvas[scope], { preset: 'original' }) };
    });
  }
  async function upload(e) {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const image = await readPicture(file);
      const item = {id:newId(), name:file.name, image};
      update(p => ({...p, gallery:[...p.gallery, item]})); setPreview(item.id); setMessage('Image added to your gallery. Apply it to a section below.');
    } catch (err) { setMessage(err.message); }
  }
  function toggleQuote(id) {
    const ids = prefs.quoteIds.includes(id) ? prefs.quoteIds.filter(x => x !== id) : [...prefs.quoteIds, id].slice(0,2);
    patch({quoteIds:ids});
  }
  function addQuote(e) {
    e.preventDefault();
    if (!quoteText.trim()) return;
    const item = {id:newId(), text:quoteText.trim(), credit:credit.trim() || 'Personal quote'};
    update(p => ({...p, customQuotes:[...(p.customQuotes || []),item], quoteIds:[item.id]}));
    setQuoteText(''); setCredit('');
  }
  const previewBg = all.find(b => b.id === preview);
  const uploadedPreview = prefs.gallery.find(b => b.id === preview);
  const eyes = prefs.eyes?.imageId === preview ? prefs.eyes : {
    imageId:preview, enabled:false, leftX:40, leftY:40, rightX:60, rightY:40, radius:1
  };
  const appearanceImage = previewBg || backgroundFor(prefs, appearanceSection, { mobile: appearanceScope === 'mobile' });
  const appearanceGradientDirection = { left:'to left', right:'to right', top:'to bottom', bottom:'to top' }[appearance.gradientDirection];
  const patchEyes = change => patch({eyes:{...eyes,...change}});
  return <div className="personalization-view">
    <div className="page-heading"><div className="eyebrow">PERSONAL SYSTEM</div><h1>Personalization</h1><p>Set account-wide display preferences and follow this device’s local clock.</p></div>
    <section className="panel"><div className="eyebrow">IDENTITY</div><h2>Personal theme</h2>
      <p>Theme selection changes this local workspace. It does not create a separate account.</p>
      <div className="theme-options">{Object.entries(themes).map(([id,t]) => <button key={id} className={'theme-option ' + (prefs.theme === id ? 'selected' : '')}
        aria-pressed={prefs.theme === id} onClick={() => update(p => p.theme === id ? p : ({
          ...p, theme:id, themeQuoteIds:{...p.themeQuoteIds, [p.theme]:p.quoteIds},
          quoteIds:p.themeQuoteIds[id] || ['theme']
        }))}>
        <PersonalEmblem theme={id} size={38}/><span><strong>{t.name}</strong><small>{t.description}</small></span></button>)}</div>
      <label className="personal-field">Greeting name<input value={prefs.name} maxLength={40} onChange={e => patch({name:e.target.value})} placeholder="Your preferred name"/></label>
    </section>
    <section className="panel"><div className="eyebrow">PERSONAL CODE</div><h2>Signature quotes</h2><p>Choose up to two for Home.</p>
      {quotes.map(q => <label className="quote-choice" key={q.id}><input type="checkbox" checked={prefs.quoteIds.includes(q.id)}
        disabled={!prefs.quoteIds.includes(q.id) && prefs.quoteIds.length >= 2} onChange={() => toggleQuote(q.id)}/><span>{q.text}<small>{q.credit}</small></span></label>)}
      <form className="personal-quote-form" onSubmit={addQuote}><input placeholder="Your quote" value={quoteText} onChange={e => setQuoteText(e.target.value)} required maxLength={300}/>
        <input placeholder="Attribution (optional)" value={credit} onChange={e => setCredit(e.target.value)} maxLength={80}/><button className="outline-button">Add quote</button></form>
    </section>
    <section className="panel"><div className="eyebrow">LOCAL TIME</div><h2>Clock & time zone</h2>
      <label className="personal-field">Clock format<select value={prefs.timeFormat} onChange={event => patch({timeFormat:event.target.value})}>
        <option value="24h">24-hour · 13:45</option><option value="12h">12-hour · 1:45 PM</option>
      </select></label>
      <div className="local-timezone"><span>FOLLOWING THIS DEVICE</span><strong>{deviceTimeZone()}</strong>
        <p>IMPERIUM uses your phone or computer’s system time zone and updates the home clock from that device. No GPS permission is needed. Your 12/24-hour preference syncs with your account.</p>
      </div>
    </section>
    <section className="panel"><div className="eyebrow">ENVIRONMENT</div><h2>Background gallery</h2>
      <label className="outline-button upload-background"><ImagePlus size={16}/> Upload image<input type="file" accept="image/*" onChange={upload}/></label>
      <div className="background-gallery">{all.map(b => <div className="background-choice" key={b.id}><button type="button" className={`background-choice-select ${preview === b.id ? 'selected' : ''}`} onClick={() => setPreview(b.id)}>
        <img src={b.image} alt=""/><span>{b.name}</span></button>{prefs.gallery.some(uploaded => uploaded.id === b.id) && <button type="button" className="background-remove" aria-label={`Delete uploaded background ${b.name}`} onClick={() => {
          if (!window.confirm(`Delete the uploaded background “${b.name}”? Any section using it will return to its default background.`)) return;
          update(current => removeUploadedBackground(current, b.id));
          if (preview === b.id) setPreview(null);
          setMessage('Uploaded background deleted. Sections that used it now use their default background.');
        }}><Trash2 size={14}/> Delete upload</button>}</div>)}</div>
      {previewBg && <div className="background-preview" style={{backgroundImage:'url(' + JSON.stringify(previewBg.image) + ')'}}><span>Background preview</span></div>}
      {uploadedPreview && <div className="eye-settings">
        <label className="studio-toggle">Manual portrait eye movement<input type="checkbox" checked={eyes.enabled} onChange={e => patchEyes({enabled:e.target.checked})}/></label>
        <small>Position each pupil on this image. Movement is subtle and disabled with reduced effects.</small>
        <div className="eye-preview"><img src={uploadedPreview.image} alt="Portrait positioning preview"/>
          {['left','right'].map(side => <i key={side} style={{left:eyes[side+'X']+'%', top:eyes[side+'Y']+'%'}}/>)}</div>
        {[['leftX','Left eye horizontal'],['leftY','Left eye vertical'],['rightX','Right eye horizontal'],['rightY','Right eye vertical'],['radius','Pupil size']].map(([key,label]) =>
          <label className="personal-slider" key={key}>{label}<input type="range" min={key === 'radius' ? .2 : 0} max={key === 'radius' ? 5 : 100} step={key === 'radius' ? .1 : .5}
            value={eyes[key]} onChange={e => patchEyes({[key]:+e.target.value})}/><span>{eyes[key]}%</span></label>)}
      </div>}
      <div className="personal-apply"><label>Section<select value={section} onChange={e => setSection(e.target.value)}>{backgroundSections.map(s => <option key={s}>{s}</option>)}</select></label>
        <label className="studio-toggle mobile-wallpaper-toggle"><span>Apply to mobile only</span><input type="checkbox" checked={mobileAssignment} onChange={e => setMobileAssignment(e.target.checked)}/></label>
        <button className="gold-button" disabled={!previewBg} onClick={() => {
          const key = mobileAssignment ? 'mobileBackgrounds' : 'backgrounds';
          patch({[key]:{...(prefs[key] || {}), [section]:preview}});
          setMessage((mobileAssignment ? 'Mobile background' : 'Background') + ' applied to ' + section + '.');
        }}>Apply background</button>
        <button type="button" className="text-link" onClick={() => {
          const key = mobileAssignment ? 'mobileBackgrounds' : 'backgrounds';
          const next = {...(prefs[key] || {})}; delete next[section]; patch({[key]:next});
          setMessage('The ' + section + ' override was removed. It now inherits the account background.');
        }}>Use inherited background</button>
      </div>
      <p className="form-note">Section-specific assignments inherit the account background when removed. Uploaded originals remain in your private workspace.</p>
      {message && <p role="status">{message}</p>}
    </section>
    <section className="panel ambient-canvas-panel"><div className="eyebrow">AMBIENT CANVAS · APPEARANCE</div><h2>Wallpaper appearance</h2>
      <p>The Original desktop preset restores the previously approved website treatment. Mobile appearance stays independently controlled unless you choose to share it.</p>
      <label className="studio-toggle ambient-same-toggle"><span>Use same appearance on all devices</span><input type="checkbox" checked={canvas.sameAcrossDevices} onChange={event => patchCanvas(current => ({...current, sameAcrossDevices:event.target.checked}))}/></label>
      <div className="ambient-canvas-controls">
        <label className="personal-field">Edit appearance for<select value={appearanceTarget} disabled={canvas.sameAcrossDevices} onChange={event => setAppearanceTarget(event.target.value)}>
          <option value="desktop">Desktop</option><option value="mobile">Mobile</option>
        </select></label>
        <label className="personal-field">Section<select value={appearanceSection} onChange={event => setAppearanceSection(event.target.value)}>{backgroundSections.map(item => <option key={item}>{item}</option>)}</select></label>
      </div>
      <label className="studio-toggle ambient-same-toggle"><span>Use a section-specific appearance for {appearanceSection}</span><input type="checkbox" checked={editingSectionAppearance} onChange={event => setEditingSectionAppearance(event.target.checked)}/></label>
      <div className="wallpaper-preset-grid" role="group" aria-label="Wallpaper appearance presets">{wallpaperAppearancePresets.map(preset => <button key={preset} type="button"
        className={appearance.preset === preset.toLowerCase() ? 'selected' : ''} aria-pressed={appearance.preset === preset.toLowerCase()}
        onClick={() => changeAppearance({preset:preset.toLowerCase()})}><strong>{preset}</strong><small>{preset === 'Original' ? 'Approved desktop look' : preset === 'Cinematic' ? 'Prominent with contrast' : preset === 'Subtle' ? 'Softly faded' : preset === 'Obsidian' ? 'Minimal visibility' : 'Adjust every value'}</small></button>)}</div>
      <div className="ambient-canvas-preview" aria-label="Live wallpaper appearance preview" style={{
        '--preview-visibility':appearance.visibility / 100, '--preview-darkness':appearance.darkness / 100,
        '--preview-brightness':appearance.brightness + '%', '--preview-contrast':appearance.contrast + '%', '--preview-blur':appearance.blur + 'px',
        '--preview-gradient-direction':appearanceGradientDirection, '--preview-gradient-strength':appearance.gradientStrength / 100,
        '--preview-x':appearance.focalX + '%', '--preview-y':appearance.focalY + '%', '--preview-fit':appearance.fit,
      }}><div className="ambient-canvas-preview-image" style={{backgroundImage:'url(' + JSON.stringify(appearanceImage.image) + ')'}}/>
        <div className="ambient-canvas-preview-shade"/><div className="ambient-canvas-preview-gradient"/>
        <div className="ambient-canvas-preview-ui" style={{'--preview-greeting-alpha':1-appearance.greetingTransparency/100,'--preview-card-alpha':1-appearance.cardTransparency/100}}>
          <div className="ambient-preview-greeting">Welcome back, Monarch.</div><div className="ambient-preview-card">Daily discipline <strong>74%</strong></div>
        </div><span>LIVE PREVIEW · {canvas.sameAcrossDevices ? 'ALL DEVICES' : appearanceTarget.toUpperCase()}</span>
      </div>
      <div className="ambient-canvas-sliders">{[
        ['visibility','Wallpaper visibility',0,100,'%'],['darkness','Background darkness',0,100,'%'],['brightness','Brightness',0,150,'%'],
        ['contrast','Contrast',50,150,'%'],['blur','Blur',0,20,'px'],['gradientStrength','Gradient strength',0,100,'%'],
        ['focalX','Image position · horizontal',0,100,'%'],['focalY','Image position · vertical',0,100,'%'],
        ['greetingTransparency','Greeting-panel transparency',0,85,'%'],['cardTransparency','Dashboard-card transparency',0,75,'%'],
      ].map(([key,label,min,max,suffix]) => <label className="personal-slider" key={key}>{label}<input type="range" min={min} max={max} value={appearance[key]}
          onChange={event => changeAppearance({[key]:Number(event.target.value)})}/><span>{appearance[key]}{suffix}</span></label>)}</div>
      <div className="ambient-canvas-controls">
        <label className="personal-field">Gradient direction<select value={appearance.gradientDirection} onChange={event => changeAppearance({gradientDirection:event.target.value})}>
          <option value="left">Left</option><option value="right">Right</option><option value="top">Top</option><option value="bottom">Bottom</option>
        </select></label>
        <label className="personal-field">Image fitting<select value={appearance.fit} onChange={event => changeAppearance({fit:event.target.value})}>
          <option value="cover">Fill screen</option><option value="contain">Show full image</option>
        </select></label>
      </div>
      <label className="studio-toggle ambient-same-toggle"><span>Adaptive intensity in focused work sections</span><input type="checkbox" checked={appearance.adaptiveIntensity} onChange={event => changeAppearance({adaptiveIntensity:event.target.checked})}/></label>
      <div className="ambient-canvas-actions">
        {editingSectionAppearance && <button type="button" className="text-link" onClick={() => resetAppearance(true)}>Use device appearance for this section</button>}
        <button type="button" className="text-link" onClick={() => resetAppearance(false)}>Reset {editingSectionAppearance ? appearanceSection + ' override' : appearanceTarget + ' appearance'} to Original</button>
      </div>
    </section>
    <section className="panel"><div className="eyebrow">DISPLAY</div><h2>Motion & lighting</h2>
      <label className="studio-toggle">Interactive lighting and parallax<input type="checkbox" checked={prefs.effects} onChange={e => patch({effects:e.target.checked})}/></label>
      {reduced && <p>Reduced effects are active. Background motion is disabled.</p>}
      <label className="personal-slider">Motion intensity<input type="range" min="0" max="100" value={prefs.motion} onChange={event => patch({motion:Number(event.target.value)})}/><span>{prefs.motion}%</span></label>
    </section>
    <ImperialWallpaperGallery gallery={prefs.gallery}/>
    <AureaSettings value={aurea} codes={aureaCodes} personalName={prefs.name} theme={prefs.theme} voice={audioVoice} reduced={reduced}
      onChange={onUpdateAurea} onPreview={onPreviewAurea} onReplayHistory={onReplayAureaHistory} onRemoveHistory={onRemoveAureaHistory} onSaveChanges={onSaveChanges}/>
    <section className="panel"><div className="eyebrow">MOBILE ASCENSION</div><h2>Bottom navigation</h2>
      <p>Home and More stay available. Choose and order the three shortcuts between them.</p>
      <div className="mobile-nav-customizer">{prefs.mobileNav.map((destination,index) => <div className="mobile-nav-custom-row" key={index}>
        <label>Shortcut {index + 1}<select value={destination} onChange={event => patch({mobileNav:setMobileNavigationDestination(prefs.mobileNav,index,event.target.value)})}>
          {mobileNavigationChoices.filter(option => option === destination || !prefs.mobileNav.includes(option)).map(option => <option key={option}>{option}</option>)}
        </select></label>
        <button type="button" className="small-icon" aria-label={'Move shortcut ' + (index + 1) + ' left'} disabled={!index} onClick={() => patch({mobileNav:moveMobileNavigation(prefs.mobileNav,index,-1)})}><ChevronUp size={15}/></button>
        <button type="button" className="small-icon" aria-label={'Move shortcut ' + (index + 1) + ' right'} disabled={index === 2} onClick={() => patch({mobileNav:moveMobileNavigation(prefs.mobileNav,index,1)})}><ChevronDown size={15}/></button>
      </div>)}</div>
      <button type="button" className="text-link" onClick={() => patch({mobileNav:defaultMobileNavigation})}>Reset mobile navigation</button>
    </section>
    <section className="panel"><div className="eyebrow">COMMAND CENTER</div><h2>Personal dashboard</h2>
      <label className="personal-field">Greeting presentation<select value={prefs.commandCenter.greetingMode} onChange={event => patch({commandCenter:{...prefs.commandCenter,greetingMode:event.target.value}})}>
        <option value="dynamic">Dynamic · local time</option><option value="custom">Custom wording</option></select></label>
      {prefs.commandCenter.greetingMode === 'custom' && <label className="personal-field">Greeting wording<input value={prefs.commandCenter.greetingText} maxLength={120} onChange={event => patch({commandCenter:{...prefs.commandCenter,greetingText:event.target.value}})} placeholder="Welcome, {name}"/><small>Use {'{name}'} for the account’s preferred title.</small></label>}
      <label className="personal-field">Interface density<select value={prefs.commandCenter.density} onChange={event => patch({commandCenter:{...prefs.commandCenter,density:event.target.value}})}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
      <p className="form-note">Card appearance and wallpaper are controlled in Ambient Canvas above. Your clock uses the format selected in Clock & time zone.</p>
      <h3>Card visibility</h3>
      {commandCenterCardChoices.map(([id,label]) => <label className="quote-choice" key={id}><input type="checkbox" checked={!prefs.commandCenter.hiddenCards.includes(id)} onChange={event => patch({commandCenter:setCommandCenterCardVisible(prefs.commandCenter,id,event.target.checked)})}/><span>{label}</span></label>)}
      <h3>Card order</h3>
      <div className="quick-record-customizer">{prefs.commandCenter.cardOrder.map((id,index) => <div className="quick-record-custom-row" key={id}><span>{commandCenterCardChoices.find(item => item[0] === id)?.[1] || id}</span>
        <button type="button" className="small-icon" aria-label={'Move ' + id + ' up'} disabled={!index} onClick={() => patch({commandCenter:moveCommandCenterCard(prefs.commandCenter,index,-1)})}><ChevronUp size={14}/></button>
        <button type="button" className="small-icon" aria-label={'Move ' + id + ' down'} disabled={index === prefs.commandCenter.cardOrder.length - 1} onClick={() => patch({commandCenter:moveCommandCenterCard(prefs.commandCenter,index,1)})}><ChevronDown size={14}/></button>
      </div>)}</div>
      <button type="button" className="text-link" onClick={() => patch({commandCenter:normalizeCommandCenter({})})}>Reset Command Center layout</button>
    </section>
    <section className="panel"><div className="eyebrow">QUICK RECORD</div><h2>Choose your actions</h2><p>Select and order the shortcuts shown on the Command Center.</p>
      <div className="quick-record-customizer">{prefs.quickRecordActions.map((action,index) => {
        const choice = quickRecordChoices.find(item => item[0] === action);
        if (!choice) return null;
        return <div className="quick-record-custom-row" key={action}><label className="quote-choice"><input type="checkbox" checked onChange={() => patch({quickRecordActions:toggleQuickRecordAction(prefs.quickRecordActions,action,false)})}/><span>{choice[1]}</span></label>
          <button type="button" className="small-icon" aria-label={'Move ' + choice[1] + ' up'} disabled={!index} onClick={() => patch({quickRecordActions:moveQuickRecordAction(prefs.quickRecordActions,index,-1)})}><ChevronUp size={14}/></button>
          <button type="button" className="small-icon" aria-label={'Move ' + choice[1] + ' down'} disabled={index === prefs.quickRecordActions.length - 1} onClick={() => patch({quickRecordActions:moveQuickRecordAction(prefs.quickRecordActions,index,1)})}><ChevronDown size={14}/></button>
        </div>;
      })}
      {quickRecordChoices.filter(([id]) => !prefs.quickRecordActions.includes(id)).map(([id,label]) => <label className="quote-choice" key={id}><input type="checkbox" onChange={() => patch({quickRecordActions:toggleQuickRecordAction(prefs.quickRecordActions,id,true)})}/><span>{label}</span></label>)}</div>
      <button type="button" className="text-link" onClick={() => patch({quickRecordActions:defaultQuickRecordActions})}>Reset Quick Record actions</button>
    </section>
    {onSaveChanges && <SaveChangesButton onSaveChanges={onSaveChanges}/>}
  </div>;
}
export function PersonalInspiration({prefs, model, open, updateModel}) {
  const theme = themes[prefs?.theme] ? prefs.theme : 'chosen';
  const figures = normalizeInspirations(model?.inspirations, themes, model?.archetypeImages)[theme];
  const move = (id, direction) => updateModel(current => ({
    ...current, inspirations: moveInspiration(current.inspirations, theme, id, direction),
  }));
  return <section className="personal-inspiration">
    <div className="personal-inspiration-heading"><div><div className="eyebrow">{themes[theme].name.toUpperCase()} / ARCHETYPES</div><h2>Personal inspirations</h2></div>
      <button type="button" className="personal-inspiration-add" onClick={() => open('inspiration', null, theme)}><Plus size={15}/> Add inspiration</button></div>
    {!figures.length ? <p className="personal-inspiration-empty">No inspirations yet. Add a figure, idea or person you want to keep in view.</p> :
      <div className="personal-figures">{figures.map((figure, index) => {
        const picture = figure.picture || model.archetypeImages?.[figure.id]?.picture;
        return <article className="personal-figure" key={figure.id}>
          {picture ? <img src={picture} alt={'Portrait of ' + figure.name}/> :
            <div className="figure-symbol"><PersonalEmblem theme={figure.id === 'phoenix' ? 'phoenix' : theme} size={38}/></div>}
          <div className="personal-figure-copy">{figure.source && <small>{figure.source}</small>}<h3>{figure.name}</h3>
            {figure.description && <p>{figure.description}</p>}
            {figure.credit && <small className="personal-figure-credit">Image: {figure.credit}</small>}
            <div className="personal-figure-controls">
              <button type="button" className="small-icon" aria-label={'Move ' + figure.name + ' up'} disabled={index === 0} onClick={() => move(figure.id, -1)}><ChevronUp size={14}/></button>
              <button type="button" className="small-icon" aria-label={'Move ' + figure.name + ' down'} disabled={index === figures.length - 1} onClick={() => move(figure.id, 1)}><ChevronDown size={14}/></button>
              <button type="button" className="text-link personal-figure-edit" onClick={() => open('inspiration', figure.id, theme)}><Pencil size={13}/> Edit inspiration</button>
            </div>
          </div>
        </article>;
      })}</div>}
  </section>;
}
