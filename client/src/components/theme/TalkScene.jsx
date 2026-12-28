import React from "react";

// A doctor in an armchair and a patient on a couch, talking.
// A line over their heads goes from a tangle to a heart.
// Used on the patient's home page. Drawn here, no image files.
const TalkScene = () => (
  <svg viewBox="100 90 620 300" aria-hidden="true">
    <ellipse cx="380" cy="372" rx="300" ry="34" fill="#5a58e8" opacity=".08" />
    <path d="M210 120 C 260 60 320 150 360 110 C 372 96 388 96 392 112 C 396 96 414 94 420 110 C 440 150 500 60 560 120" fill="none" stroke="#5f5c7c" strokeWidth="2" strokeLinecap="round" />
    <path d="M380 108 c-10 -14 -30 -4 -18 12 l18 18 l18 -18 c12 -16 -8 -26 -18 -12z" fill="#ff8fa8" />
    <circle cx="196" cy="128" r="20" fill="none" stroke="#5f5c7c" strokeWidth="2" />
    <circle cx="196" cy="128" r="12" fill="none" stroke="#5f5c7c" strokeWidth="2" />
    <g fill="none" stroke="#5f5c7c" strokeWidth="2">
      <circle cx="574" cy="126" r="20" />
      <circle cx="568" cy="120" r="12" />
      <circle cx="580" cy="132" r="10" />
      <circle cx="572" cy="128" r="16" />
    </g>
    {/* Table with a plant */}
    <rect x="346" y="278" width="68" height="86" rx="10" fill="#dcdcff" />
    <rect x="340" y="268" width="80" height="16" rx="8" fill="#c9c8ff" />
    <path d="M380 266 c-18 -10 -26 -30 -14 -40 c10 10 14 22 14 40z M380 266 c18 -10 26 -30 14 -40 c-10 10 -14 22 -14 40z" fill="#3fa596" />
    <rect x="368" y="250" width="24" height="20" rx="5" fill="#fff" stroke="#c9c8ff" strokeWidth="2" />
    {/* The doctor */}
    <rect x="120" y="230" width="150" height="130" rx="30" fill="#3d3a7a" />
    <rect x="132" y="296" width="126" height="40" rx="14" fill="#4b47a0" />
    <rect x="124" y="352" width="10" height="20" rx="4" fill="#2c2a5c" />
    <rect x="256" y="352" width="10" height="20" rx="4" fill="#2c2a5c" />
    <path d="M170 300 C 168 250 180 214 212 210 C 244 214 254 250 250 300Z" fill="#8fdcd0" />
    <path d="M200 300 L 290 300 C 300 300 304 330 296 360 L 280 360 L 276 322 L 200 322Z" fill="#3fa596" />
    <path d="M282 360 h26 c4 0 6 8 0 10 h-30z" fill="#2c2a5c" />
    <g transform="rotate(-14 243 271)">
      <rect x="226" y="250" width="34" height="42" rx="4" fill="#fff" />
      <path d="M234 262 h18 M234 270 h18 M234 278 h12" stroke="#c9c8ff" strokeWidth="3" />
    </g>
    <path d="M232 262 C 250 262 256 272 248 284" stroke="#8fdcd0" strokeWidth="14" strokeLinecap="round" fill="none" />
    <rect x="204" y="190" width="16" height="22" rx="6" fill="#f4c7a6" />
    <circle cx="212" cy="172" r="24" fill="#f4c7a6" />
    <path d="M188 172 C 184 140 240 136 236 168 C 228 152 200 150 188 172Z" fill="#d9d9e6" />
    <circle cx="204" cy="172" r="8" fill="none" stroke="#1f1d3d" strokeWidth="2.4" />
    <circle cx="224" cy="172" r="8" fill="none" stroke="#1f1d3d" strokeWidth="2.4" />
    <path d="M212 172 h4" stroke="#1f1d3d" strokeWidth="2.4" />
    <path d="M208 186 q6 4 12 0" stroke="#c9775f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    {/* The patient */}
    <path d="M470 280 h200 c14 0 22 14 18 30 l-8 40 h-216 l-6 -46 c-2 -14 4 -24 12 -24z" fill="#5a58e8" />
    <path d="M662 236 c18 0 30 18 26 44 l-22 4 z" fill="#4542c9" />
    <rect x="470" y="300" width="200" height="22" rx="10" fill="#7a78f0" />
    <rect x="478" y="348" width="10" height="20" rx="4" fill="#2c2a5c" />
    <rect x="664" y="348" width="10" height="20" rx="4" fill="#2c2a5c" />
    <path d="M600 300 C 596 252 606 222 636 220 C 664 224 668 260 660 300Z" fill="#3fa596" />
    <path d="M612 300 L 520 296 C 506 296 500 320 506 340 L 520 342 L 528 318 L 612 322Z" fill="#2f2c66" />
    <path d="M504 340 h-22 c-4 0 -6 8 0 10 h26z" fill="#1f1d3d" />
    <path d="M612 246 C 590 238 572 222 566 200" stroke="#3fa596" strokeWidth="14" strokeLinecap="round" fill="none" />
    <circle cx="564" cy="194" r="9" fill="#f4c7a6" />
    <rect x="624" y="196" width="16" height="24" rx="6" fill="#f4c7a6" />
    <circle cx="632" cy="178" r="24" fill="#f4c7a6" />
    <path d="M606 186 C 598 146 660 140 660 176 C 664 200 660 214 652 220 C 654 196 648 172 632 166 C 620 172 612 180 606 186Z" fill="#2a2754" />
    <path d="M620 180 q4 3 8 0" stroke="#7a4b3a" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    <path d="M622 192 q6 4 10 0" stroke="#c9775f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
  </svg>
);

export default TalkScene;
