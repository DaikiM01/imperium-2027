import React from 'react';

export function Laurel({ size = 36 }) {
  return <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
    {[false, true].map(flip => <g key={String(flip)} transform={flip ? 'translate(64 0) scale(-1 1)' : undefined} stroke="currentColor" strokeWidth="1.4">
      <path d="M31 56 C9 48 7 24 22 9"/>
      {Array.from({ length: 7 }, (_, i) => {
        const x = [24,18,14,13,14,17,22][i], y = [50,45,39,32,25,18,12][i];
        return <g key={i}><path d={'M'+x+' '+y+' q-9 -1 -9 -8 q8 1 9 8'}/><path d={'M'+x+' '+y+' q1 -8 7 -11 q0 8 -7 11'}/></g>;
      })}
    </g>)}
    <path d="M26 57 L38 53 M38 57 L26 53" stroke="currentColor" strokeWidth="1.5"/>
  </svg>;
}

export function MedicalMark({ size = 36 }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M24 5v38 M19 10c0-5 10-5 10 0 0 5-15 7-15 14 0 6 19 7 19 12 0 3-4 5-8 6"/>
    <circle cx="24" cy="5" r="2"/>
  </svg>;
}
export function Ouroboros({ size = 36 }) {
  return <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
    <path d="M34 8C20 0 5 10 5 24a19 19 0 0 0 37 6c4-10-1-18-8-22Z"/>
    <path d="M33 8l-7 2 5 5 6-3 M12 18a13 13 0 1 0 24 3 M31 10l1 1"/>
  </svg>;
}

// Original illustration: a stone portrait framed by a classical colonnade.
export function ImperialArt() {
  return <svg className="imperial-art" viewBox="0 0 550 340" preserveAspectRatio="xMaxYMid slice" role="img" aria-label="Classical marble portrait and Roman architecture">
    <defs>
      <linearGradient id="stone" x1="0" y1=".15" x2="1" y2=".75"><stop stopColor="#e6dfce"/><stop offset=".34" stopColor="#b8b3a4"/><stop offset=".68" stopColor="#77766d"/><stop offset="1" stopColor="#343632"/></linearGradient>
      <linearGradient id="face" x1="0" y1=".1" x2="1" y2=".8"><stop stopColor="#e5ddc9"/><stop offset=".45" stopColor="#bdb6a5"/><stop offset="1" stopColor="#66665e"/></linearGradient>
      <linearGradient id="column" x1="0" x2="1"><stop stopColor="#1a1a19"/><stop offset=".35" stopColor="#57534a"/><stop offset=".64" stopColor="#38362f"/><stop offset="1" stopColor="#171716"/></linearGradient>
      <radialGradient id="halo"><stop stopColor="#6b2829"/><stop offset=".7" stopColor="#401b1e"/><stop offset="1" stopColor="#241719"/></radialGradient>
      <linearGradient id="fade"><stop stopColor="#151514" stopOpacity="0"/><stop offset="1" stopColor="#151514"/></linearGradient>
      <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="3" stitchTiles="stitch"/></filter>
      <clipPath id="bustClip"><path d="M240 340l9-45 52-27 14-38-15-17-20-6-13-15 1-17-17-5 13-21 6-24c-4-39 20-71 62-77 42-7 78 15 88 49 8 31-4 58-21 83l-8 49 18 32 67 36 19 39Z"/></clipPath>
    </defs>
    <circle cx="335" cy="155" r="132" fill="url(#halo)"/>
    <circle cx="335" cy="155" r="126" fill="none" stroke="#9b5950" strokeOpacity=".7"/>
    <circle cx="335" cy="155" r="117" fill="none" stroke="#a16d57" strokeOpacity=".35"/>
    <g opacity=".67">
      {[12,65,460,511].map((x, i) => <g key={x}>
        <path d={'M'+x+' 57 h35 l-4 12 h-27Z'} fill="url(#column)"/>
        <rect x={x+6} y="69" width="23" height="202" fill="url(#column)"/>
        {[10,15,20,25].map(dx => <path key={dx} d={'M'+(x+dx)+' 74v191'} stroke="#767064" strokeOpacity=".24"/>)}
        <path d={'M'+x+' 269h35l4 10h-43Z'} fill="url(#column)"/>
      </g>)}
      <path d="M0 48h112v8H0z M446 48h104v8H446z M0 37h119v6H0z M442 37h108v6H442z" fill="#47433b"/>
      <path d="M0 33h122 M443 33h107 M0 284h113 M441 284h109" stroke="#777064"/>
    </g>
    <path d="M240 340l9-45 52-27 14-38-15-17-20-6-13-15 1-17-17-5 13-21 6-24c-4-39 20-71 62-77 42-7 78 15 88 49 8 31-4 58-21 83l-8 49 18 32 67 36 19 39Z" fill="url(#stone)"/>
    <path d="M305 213l18 19 30-7 36-35-7 48 17 31-53 34-45-35 14-38Z" fill="#77766c"/>
    <path d="M315 230l26 13 28-17-18 35-37 10-13-3Z" fill="#a7a08e"/>
    <path d="M288 101c-9 18-12 35-18 47l-6 5-13 17 17 5-1 13 12 9 3 10 21 6 20 13 28-12 34-34 10-38-17-41-51-21Z" fill="url(#face)"/>
    <path d="M273 139l14-8 20 1 9 6-22-1-18 7Z" fill="#6e6c60"/>
    <path d="M274 146l15-4 15 2-12 6-11-1Z" fill="#53554d"/>
    <path d="M281 146l9-2 7 1-9 3Z" fill="#d2c7b0"/>
    <path d="M272 151l-9 16 10 3 6-2 M268 181l12-1 11 4-13 1 M271 191l12 2 8-3" fill="none" stroke="#6d6b5e" strokeWidth="2"/>
    <path d="M295 154l22-9 21 4-18 11-20 7Z" fill="#a09a88"/>
    <path d="M298 198l19 8 30-15-20 24-23 1Z" fill="#858273"/>
    <path d="M274 124c-3-36 12-65 48-75 37-13 80 4 96 36 18 34 1 67-18 91l-17 21-10-28 9-27-14-15-17 6-10-16-16-8-16 7-14 11-11 2Z" fill="#77766b"/>
    {Array.from({ length: 43 }, (_, i) => {
      const row = Math.floor(i / 9), col = i % 9;
      const x = 284 + col * 14 + (row % 2) * 5, y = 69 + row * 16 + Math.abs(col - 4) * 4;
      if ((row === 0 && (col < 2 || col > 6)) || (row === 4 && col < 6) || (row === 3 && col < 4)) return null;
      return <g key={i} transform={'translate('+x+' '+y+') rotate('+(i % 3 * 13 - 13)+')'}>
        <path d="M-6 4C-11-3-4-10 3-8S10 0 5 5C2 9-4 8-5 4c-1-3 2-6 5-5" fill="none" stroke="#aca694" strokeWidth="2.5"/>
        <path d="M-5 5c3 4 9 3 12-1" fill="none" stroke="#4e5048" strokeWidth="2"/>
      </g>;
    })}
    <path d="M374 141c13-9 23 1 19 15-3 12-12 21-21 20l-5-9 5-13Z" fill="#aaa28f" stroke="#737064" strokeWidth="2"/>
    <path d="M377 151c10-10 14 2 5 11l-8 5 4-11" fill="none" stroke="#656357" strokeWidth="2.5"/>
    <path d="M249 295l51-28 44 34 55-35 68 35 23 39H240Z" fill="url(#stone)"/>
    <g fill="none" strokeLinecap="round">
      <path d="M263 296l74 44 M278 283l82 57 M295 278l79 62 M403 274l-44 66 M425 286l-42 54 M450 296l-38 44" stroke="#62645c" strokeWidth="5" opacity=".7"/>
      <path d="M265 290l81 50 M284 279l83 61 M409 275l-43 65 M435 288l-43 52" stroke="#d3cbb5" strokeWidth="2" opacity=".7"/>
      <path d="M290 116l8 3 5-3 M311 102l4 10 11 4 M345 145l-7 13 3 5-12 16 M359 187l-7 14 3 9 M317 251l9 7-3 8 M281 304l12 8-3 7" stroke="#646457" strokeWidth="1.1" opacity=".65"/>
    </g>
    <rect x="235" y="42" width="280" height="298" clipPath="url(#bustClip)" filter="url(#grain)" opacity=".14" style={{mixBlendMode:'multiply'}}/>
  </svg>;
}
