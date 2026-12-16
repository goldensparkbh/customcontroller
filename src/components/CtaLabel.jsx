import React from 'react';

/** Content of the main "design yours" button: label + red arrow cap (the two logo colours). Use with .cc-btn--duo. */
export default function CtaLabel({ children }) {
  return (
    <>
      <span>{children}</span>
      <i className="cc-btn__cap" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </i>
    </>
  );
}
