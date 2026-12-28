import React from "react";

// The login and register picture: a warm photo, with the shining sun
// glowing over it as if sunlight is coming in.
// sun: where the sun sits, as { top, right } in pixels.
// "id" keeps the gradient names unique on the page.

// Rays all the way round the sun, long and short in turn.
const RAYS = Array.from({ length: 24 }, (_, i) => {
  const a = (i * 15 * Math.PI) / 180;
  const inner = 62;
  const outer = i % 2 ? 92 : 118;
  return { x1: 150 + Math.cos(a) * inner, y1: 150 + Math.sin(a) * inner, x2: 150 + Math.cos(a) * outer, y2: 150 + Math.sin(a) * outer };
});

const SunPanel = ({ id = "sun", title, text, photo, sun = { top: 110, right: -60 } }) => (
  <div className="sh-auth-art" style={{ backgroundImage: `url(${photo})` }}>
    <div className="sh-auth-sun" style={sun} aria-hidden="true">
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
        <g className="sh-sun-rays" stroke="#fff3c4" strokeWidth="5" strokeLinecap="round" opacity=".85">
          {RAYS.map((r, i) => (
            <line key={i} x1={r.x1.toFixed(0)} y1={r.y1.toFixed(0)} x2={r.x2.toFixed(0)} y2={r.y2.toFixed(0)} />
          ))}
        </g>
        <circle cx="150" cy="150" r="52" fill={`url(#${id}-sun)`} opacity=".95" />
      </svg>
    </div>
    <div className="sh-auth-words">
      <h2>{title}</h2>
      {text && <p>{text}</p>}
    </div>
  </div>
);

export default SunPanel;
