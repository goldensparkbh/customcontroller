import React from 'react';

/* Tiny inline flags for the currency switcher (no network request, renders on every OS). */
const serrated = (x, color, h = 16, n = 5, depth = 3) => {
  const step = h / n;
  let d = `M0 0 H${x} `;
  for (let i = 0; i < n; i += 1) d += `L${x + depth} ${step * i + step / 2} L${x} ${step * (i + 1)} `;
  d += `H0 Z`;
  return <path d={d} fill={color} />;
};

const FLAGS = {
  BHD: (<><rect width="24" height="16" fill="#ce1126" />{serrated(7, '#fff')}</>),
  QAR: (<><rect width="24" height="16" fill="#8a1538" />{serrated(7, '#fff', 16, 9, 2.2)}</>),
  SAR: (<><rect width="24" height="16" fill="#006c35" /><rect x="6" y="10" width="12" height="1.3" rx=".6" fill="#fff" /><rect x="7" y="5" width="10" height="3" rx="1" fill="#fff" opacity=".85" /></>),
  AED: (<><rect width="24" height="16" fill="#fff" /><rect width="24" height="5.33" fill="#00732f" /><rect y="10.67" width="24" height="5.33" fill="#000" /><rect width="6.5" height="16" fill="#ff0000" /></>),
  KWD: (<><rect width="24" height="16" fill="#fff" /><rect width="24" height="5.33" fill="#007a3d" /><rect y="10.67" width="24" height="5.33" fill="#ce1126" /><path d="M0 0 L7 5.33 V10.67 L0 16 Z" fill="#000" /></>),
  OMR: (<><rect width="24" height="16" fill="#fff" /><rect y="5.33" width="24" height="5.34" fill="#db161b" /><rect y="10.67" width="24" height="5.33" fill="#008000" /><rect width="7" height="16" fill="#db161b" /></>),
  USD: (<><rect width="24" height="16" fill="#fff" />{[0, 2, 4, 6, 8, 10, 12, 14].map((y) => <rect key={y} y={y * 1.0} width="24" height="1.1" fill="#b22234" />)}<rect width="10.5" height="8.6" fill="#3c3b6e" /></>),
};

export default function Flag({ code, className = 'cc-pill__flag' }) {
  const body = FLAGS[code];
  if (!body) return null;
  return (
    <svg className={className} viewBox="0 0 24 16" aria-hidden="true" preserveAspectRatio="none">{body}</svg>
  );
}
