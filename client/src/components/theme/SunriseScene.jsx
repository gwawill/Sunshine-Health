import React from "react";

// A sunrise over soft mountains, with a person meditating on a hill.
// Used behind the login and register pages. Drawn here, no image files.
// "id" keeps the gradient names unique if two scenes are on one page.

// Stars and sun rays from a fixed seed, so they never move between renders.
const makeStars = () => {
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: 60 }, () => {
    const x = rnd() * 1440;
    const y = rnd() * 220;
    return { x, y, r: 0.6 + rnd() * 1.5, o: 0.2 + (1 - y / 220) * 0.7 };
  });
};
const STARS = makeStars();
const RAYS = Array.from({ length: 13 }, (_, i) => {
  const a = ((196 + i * 12) * Math.PI) / 180;
  return { x1: 1030 + Math.cos(a) * 138, y1: 400 + Math.sin(a) * 138, x2: 1030 + Math.cos(a) * 180, y2: 400 + Math.sin(a) * 180 };
});

const Butterfly = ({ x, y, color, delay = "0s", scale = 1 }) => (
  <g className="sh-fly" style={{ animationDelay: delay }}>
    <path
      transform={`translate(${x} ${y}) scale(${scale})`}
      d="M0 0 c-14 -16 -26 -6 -18 6 c-10 6 -2 18 12 6 c4 10 18 8 12 -6 c14 -10 2 -20 -6 -6z"
      fill={color}
    />
  </g>
);

// focus: "wide" shows the whole scene; "sun" keeps the sun and the person
// in view when the box is narrow (the half-page login and register panels).
const VIEWS = { wide: "0 0 1440 640", sun: "620 0 820 640" };

const SunriseScene = ({ id = "sun", focus = "wide" }) => (
  <svg preserveAspectRatio="xMidYMax slice" viewBox={VIEWS[focus] ?? VIEWS.wide} aria-hidden="true">
    <defs>
      <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#4f4bd6" />
        <stop offset=".35" stopColor="#7d79f0" />
        <stop offset=".62" stopColor="#c3b3f5" />
        <stop offset=".82" stopColor="#ffc9a6" />
        <stop offset="1" stopColor="#ffe08f" />
      </linearGradient>
      <radialGradient id={`${id}-glow`} cx=".5" cy=".5" r=".5">
        <stop offset="0" stopColor="#fff4c4" stopOpacity=".9" />
        <stop offset="1" stopColor="#ffd27a" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}-hill`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#e9e3ff" />
        <stop offset="1" stopColor="#cfc6fb" />
      </linearGradient>
    </defs>
    <rect width="1440" height="640" fill={`url(#${id}-sky)`} />
    <g fill="#fff">
      {STARS.map((st, i) => (
        <circle key={i} cx={st.x.toFixed(0)} cy={st.y.toFixed(0)} r={st.r.toFixed(1)} opacity={st.o.toFixed(2)} />
      ))}
    </g>
    <circle cx="1030" cy="400" r="300" fill={`url(#${id}-glow)`} />
    <g className="sh-sun">
      <g stroke="#fff0b0" strokeWidth="6" strokeLinecap="round" opacity=".8">
        {RAYS.map((r, i) => (
          <line key={i} x1={r.x1.toFixed(0)} y1={r.y1.toFixed(0)} x2={r.x2.toFixed(0)} y2={r.y2.toFixed(0)} />
        ))}
      </g>
      <circle cx="1030" cy="400" r="112" fill="#f9c74f" />
      <circle cx="1012" cy="382" r="96" fill="#ffd970" opacity=".6" />
    </g>
    <path d="M0 430 L150 330 L260 400 L390 300 L520 410 L640 350 L760 430 L900 340 L1040 440 L1180 330 L1320 420 L1440 360 V640 H0Z" fill="#b9aef5" />
    <path d="M0 480 C 200 430 380 450 600 490 S 1020 520 1440 470 V640 H0Z" fill="#8c80ea" opacity=".75" />
    <path d="M0 545 C 260 505 520 520 760 550 S 1180 585 1440 540 V640 H0Z" fill="#6f66dc" />
    <ellipse cx="1030" cy="640" rx="330" ry="110" fill={`url(#${id}-hill)`} />
    {/* The person meditating */}
    <g transform="translate(1030 448)">
      <path d="M-92 82 C-90 56 -40 50 0 56 C40 50 90 56 92 82 C70 96 -70 96 -92 82Z" fill="#3fa596" />
      <path d="M-60 80 C-30 72 30 72 60 80" stroke="#2f8b7e" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M-38 60 C-44 20 -36 -8 0 -12 C36 -8 44 20 38 60Z" fill="#7fd1c3" />
      <path d="M-30 0 C-52 18 -66 44 -74 64" stroke="#7fd1c3" strokeWidth="16" strokeLinecap="round" fill="none" />
      <path d="M30 0 C52 18 66 44 74 64" stroke="#7fd1c3" strokeWidth="16" strokeLinecap="round" fill="none" />
      <circle cx="-76" cy="66" r="9" fill="#f4c7a6" />
      <circle cx="76" cy="66" r="9" fill="#f4c7a6" />
      <rect x="-8" y="-26" width="16" height="18" rx="6" fill="#f4c7a6" />
      <circle cx="0" cy="-46" r="26" fill="#f4c7a6" />
      <path d="M-27 -44 C-30 -78 30 -80 27 -44 C20 -60 -20 -62 -27 -44Z" fill="#e8b65a" />
      <path d="M-27 -46 C-34 -20 -30 -6 -22 2 C-22 -16 -20 -34 -14 -48Z" fill="#e8b65a" />
      <path d="M-10 -44 q5 4 10 0 M4 -44 q5 4 10 0" stroke="#7a4b3a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M-4 -33 q4 3 8 0" stroke="#c9775f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </g>
    <Butterfly x={880} y={360} color="#ffd25e" />
    <Butterfly x={1190} y={330} color="#ff9fb8" delay="1.2s" scale={0.85} />
    <Butterfly x={1240} y={420} color="#ffffff" delay=".6s" scale={0.7} />
  </svg>
);

export default SunriseScene;
