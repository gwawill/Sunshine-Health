import React from "react";

// The login and register picture: a warm photo, with sunlight glowing over it.
// sun: where the sun's middle sits, in percent of the picture, as
//   { left: "72%", top: "45%" }. Percent keeps it on the same spot of the
//   photo on any screen size. phoneLeft and phoneTop (optional) move it on
//   narrow screens, where the words take more room.
// glowOnly: only a soft glow, no drawn sun. Use it when the photo already
//   shows the real sun, so the page does not get two suns.
// "id" keeps the gradient names unique on the page.

// Rays all the way round the sun, long and short in turn.
const RAYS = Array.from({ length: 24 }, (_, i) => {
  const a = (i * 15 * Math.PI) / 180;
  const inner = 62;
  const outer = i % 2 ? 92 : 118;
  return { x1: 150 + Math.cos(a) * inner, y1: 150 + Math.sin(a) * inner, x2: 150 + Math.cos(a) * outer, y2: 150 + Math.sin(a) * outer };
});

// The spot goes in CSS variables, so design.css can use the phone spot
// on narrow screens.
const sunPlace = ({ left, top, phoneLeft = left, phoneTop = top }) => ({
  "--sun-left": left,
  "--sun-top": top,
  "--sun-phone-left": phoneLeft,
  "--sun-phone-top": phoneTop,
});

const SunPanel = ({ id = "sun", title, text, photo, sun = { left: "72%", top: "45%" }, glowOnly = false }) => (
  <div className="sh-auth-art" style={{ backgroundImage: `url(${photo})` }}>
    <div className={`sh-auth-sun${glowOnly ? " sh-glow-only" : ""}`} style={sunPlace(sun)} aria-hidden="true">
      <svg viewBox="0 0 300 300">
        <defs>
          <radialGradient id={`${id}-glow`} cx=".5" cy=".5" r=".5">
            <stop offset="0" stopColor="#fff4c4" stopOpacity=".95" />
            <stop offset=".5" stopColor="#ffd970" stopOpacity=".45" />
            <stop offset="1" stopColor="#ffd970" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={`${id}-sun`} cx=".42" cy=".38" r=".7">
            <stop offset="0" stopColor="#fff0b0" />
            <stop offset="1" stopColor="#f5b82e" />
          </radialGradient>
        </defs>
        <circle cx="150" cy="150" r="150" fill={`url(#${id}-glow)`} />
        {!glowOnly && (
          <>
            <g className="sh-sun-rays" stroke="#fff3c4" strokeWidth="5" strokeLinecap="round" opacity=".85">
              {RAYS.map((r, i) => (
                <line key={i} x1={r.x1.toFixed(0)} y1={r.y1.toFixed(0)} x2={r.x2.toFixed(0)} y2={r.y2.toFixed(0)} />
              ))}
            </g>
            <circle cx="150" cy="150" r="52" fill={`url(#${id}-sun)`} opacity=".95" />
          </>
        )}
      </svg>
    </div>
    <div className="sh-auth-words">
      <h2>{title}</h2>
      {text && <p>{text}</p>}
    </div>
  </div>
);

export default SunPanel;
