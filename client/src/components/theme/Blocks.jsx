import React from "react";

// Small building blocks of the Sunshine design (theme/design.css).
// Every page uses these, so the whole app looks the same.

// Page title, a short line under it, and an optional picture or buttons.
export const PageHeader = ({ title, subtitle, image, actions }) => (
  <div className="sh-head">
    <div>
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
    {actions && <div className="sh-actions">{actions}</div>}
    {image && <img src={image} alt="" />}
  </div>
);

// A big soft banner with a picture on the right.
// plain: a white card instead of the lavender-to-peach gradient.
export const Hero = ({ kicker, kickerIcon = "ri-sun-line", title, text, actions, image, plain = false, children }) => (
  <div className={`sh-hero ${plain ? "sh-plain" : ""}`}>
    <div>
      {kicker && (
        <span className="sh-kicker">
          <i className={kickerIcon}></i> {kicker}
        </span>
      )}
      <h1>{title}</h1>
      {text && <p>{text}</p>}
      {children}
      {actions && <div className="sh-actions">{actions}</div>}
    </div>
    {image && <div className="sh-hero-pic" style={{ backgroundImage: `url(${image})` }} aria-hidden="true" />}
  </div>
);

// A white card with a colored icon, a title and an optional line under it.
// tone: main, gold, teal, red, peach, white
export const Card = ({ icon, tone = "main", title, sub, extra, className = "", children }) => (
  <div className={`sh-card ${className}`}>
    {(icon || title) && (
      <div className="sh-card-h">
        {icon && (
          <div className={`sh-ico sh-i-${tone}`}>
            <i className={icon}></i>
          </div>
        )}
        <div>
          {title && <h3>{title}</h3>}
          {sub && <span className="sh-sub">{sub}</span>}
        </div>
        {extra && <div className="sh-extra">{extra}</div>}
      </div>
    )}
    {children}
  </div>
);

// A small summary card: icon, a big value and a label.
export const Stat = ({ icon, tone = "main", value, label }) => (
  <div className="sh-card sh-stat">
    <div className={`sh-ico sh-i-${tone}`}>
      <i className={icon}></i>
    </div>
    <div>
      <div className="sh-v">{value}</div>
      <div className="sh-s">{label}</div>
    </div>
  </div>
);

// A soft colored label. tone: ok, wait, high, info, grey, med
export const Tag = ({ tone = "grey", icon, children }) => (
  <span className={`sh-tag sh-t-${tone}`}>
    {icon && <i className={icon}></i>}
    {children}
  </span>
);

// Status of a booking, as a colored label.
const STATUS = {
  pending: ["wait", "Pending"],
  approved: ["ok", "Approved"],
  rejected: ["high", "Rejected"],
  completed: ["grey", "Completed"],
  missed: ["grey", "Missed"],
};
export const StatusTag = ({ status }) => {
  const [tone, text] = STATUS[status] ?? ["grey", status];
  return <Tag tone={tone}>{text}</Tag>;
};

// Two letters for an avatar: "Maya Brooks" -> "MB".
export const initials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("") || "?";

export const Avatar = ({ name, size }) => (
  <span className="sh-avatar" style={size ? { width: size, height: size, fontSize: size * 0.36 } : undefined}>
    {initials(name)}
  </span>
);

// A drawn face for moods 1 (very low) to 5 (very good).
const FACE_COLORS = ["#e5717d", "#f19a6b", "#f5b82e", "#7fc9a3", "#3fa596"];
export const MoodFace = ({ mood, size = 28 }) => {
  const k = [-6, -3, 0, 4, 7][mood - 1];
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      <circle cx="15" cy="15" r="14" fill={FACE_COLORS[mood - 1]} />
      <circle cx="10.5" cy="12" r="1.8" fill="#1f1d3d" />
      <circle cx="19.5" cy="12" r="1.8" fill="#1f1d3d" />
      <path d={`M9 ${19 - k / 3} Q15 ${19 + k} 21 ${19 - k / 3}`} stroke="#1f1d3d" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
};

// A friendly empty state with a picture.
export const Empty = ({ image, title, text, children }) => (
  <div className="sh-empty">
    {image && <img src={image} alt="" />}
    {title && <h3>{title}</h3>}
    {text && <p>{text}</p>}
    {children}
  </div>
);
