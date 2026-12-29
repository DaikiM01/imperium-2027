import React, { useId } from 'react';

/** Official Infinite Sequence mark, based on the geometry supplied by the user. */
export default function SequenceEmblem({ compact = false, className = '' }) {
  const titleId = useId();
  return <header className={`sequence-brand ${compact ? 'sequence-brand-compact' : ''} ${className}`}>
    <p className="sequence-brand-kicker">IMPERIUM · TRADING INTELLIGENCE</p>
    <h1>INFINITE SEQUENCE</h1>
    <svg className="sequence-emblem" viewBox="0 0 320 210" role="img" aria-labelledby={titleId}>
      <title id={titleId}>Infinite Sequence: 3, 6 and 9 within a triangle and concentric circles</title>
      <circle cx="160" cy="100" r="85" fill="none" stroke="#806c3d" strokeWidth=".8"/>
      <circle cx="160" cy="100" r="73" fill="none" stroke="#51462c" strokeDasharray="2 5"/>
      <path d="M160 27 L96.8 136.5 L223.2 136.5 Z" fill="#c5a45b" fillOpacity=".035" stroke="#b99b57" strokeWidth="1.3"/>
      <g fill="#171611" stroke="#c5a45b">
        <circle cx="160" cy="27" r="20"/><circle cx="96.8" cy="136.5" r="20"/><circle cx="223.2" cy="136.5" r="20"/>
      </g>
      <g fontFamily="Georgia, serif" fontSize="25" fill="#dfc389" textAnchor="middle">
        <text x="160" y="35">3</text><text x="96.8" y="144.5">6</text><text x="223.2" y="144.5">9</text>
      </g>
      <text x="160" y="104" textAnchor="middle" fontSize="11" letterSpacing="3" fill="#d6b675">SEQUENCE</text>
      <text x="160" y="207" textAnchor="middle" fontSize="9" letterSpacing="2" fill="#a79a7b">TIME · PRICE · DIVERGENCE</text>
    </svg>
    <p className="sequence-brand-motto">TIME · PRICE · DIVERGENCE <span>NO SWEEP. NO TRADE.</span></p>
  </header>;
}
