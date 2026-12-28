import React from "react";

// The Sunshine Health logo: a small sun, with the name beside it.
// showName={false} gives only the sun (for the folded sidebar).
const SunLogo = ({ size = 30, showName = true, className = "" }) => (
  <span className={`d-inline-flex align-items-center gap-2 ${className}`}>
    <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true">
      <circle cx="13" cy="13" r="6" fill="#F5B82E" />
      <g stroke="#F5B82E" strokeWidth="2.2" strokeLinecap="round">
        <path d="M13 1v3M13 22v3M1 13h3M22 13h3M4.5 4.5l2 2M19.5 19.5l2 2M4.5 21.5l2-2M19.5 6.5l2-2" />
      </g>
    </svg>
    {showName && (
      <span style={{ fontFamily: "var(--sh-heading)", fontWeight: 900, fontSize: size * 0.66, color: "var(--sh-ink)" }}>
        Sunshine Health
      </span>
    )}
  </span>
);

export default SunLogo;
