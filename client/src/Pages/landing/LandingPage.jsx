import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Collapse } from "antd";
import SunLogo from "../../components/theme/SunLogo";
import { Avatar } from "../../components/theme/Blocks";
import heroPhoto from "../../Assets/photos/home-patient.jpg";
import reviewPhoto from "../../Assets/photos/reviews.jpg";
import teamPhoto from "../../Assets/photos/home-team.jpg";
import {
  SHOW_DEMO,
  HOW_IT_WORKS,
  FEATURES,
  PRIVACY_POINTS,
  DOCTOR_POINTS,
  FAQ,
  DEMO_BADGES,
  DEMO_STATS,
  DEMO_DOCTORS,
  DEMO_REVIEWS,
} from "./landingContent";

// The public landing page (spec B14, task T31). A visitor who is not
// logged in sees it at "/". Made-up content shows only in demo builds
// (landingContent.js).

// Where to go after the next login ("Join as a doctor" -> Apply Doctor).
export const AFTER_LOGIN_KEY = "afterLogin";

const Section = ({ id, kicker, title, text, className = "", children }) => (
  <section id={id} className={`sh-land-sec ${className}`}>
    <div className="sh-land-wrap">
      {(kicker || title) && (
        <div className="sh-land-title">
          {kicker && <span className="sh-kicker">{kicker}</span>}
          {title && <h2>{title}</h2>}
          {text && <p>{text}</p>}
        </div>
      )}
      {children}
    </div>
  </section>
);

const LandingPage = () => {
  const navigate = useNavigate();

  const joinAsDoctor = () => {
    sessionStorage.setItem(AFTER_LOGIN_KEY, "/apply-doctor");
    navigate("/register");
  };

  return (
    <div className="sh-land">
      {/* ---- top bar ---- */}
      <header className="sh-land-nav">
        <div className="sh-land-wrap">
          <Link to="/" aria-label="Sunshine Health home">
            <SunLogo size={30} />
          </Link>
          <nav className="sh-land-links" aria-label="Page sections">
            <a href="#how">How it works</a>
            <a href="#features">Features</a>
            <a href="#privacy">Privacy</a>
            <a href="#doctors">For doctors</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="sh-actions">
            <Link to="/login" className="sh-land-login">
              Log in
            </Link>
            <Button type="primary" onClick={() => navigate("/register")}>
              Get started
            </Button>
          </div>
        </div>
      </header>

      {/* ---- hero ---- */}
      <section className="sh-land-hero">
        <div className="sh-land-wrap sh-land-hero-grid">
          <div>
            <span className="sh-kicker">
              <i className="ri-sun-line" /> Mental health care, with a doctor in every step
            </span>
            <h1>
              Feel better, <span className="sh-land-accent">one small step</span> at a time
            </h1>
            <p>
              Check in, talk to a licensed doctor in a private chat, and follow a plan your doctor approved. AI does the
              paperwork, so your doctor can focus on you.
            </p>
            <div className="sh-actions">
              <Button type="primary" size="large" onClick={() => navigate("/register")}>
                Get started
              </Button>
              <Button size="large" onClick={joinAsDoctor}>
                Join as a doctor
              </Button>
            </div>
            <div className="sh-land-badges">
              {(SHOW_DEMO ? DEMO_BADGES : ["Licensed doctors", "Doctor-approved plans", "Private by design"]).map((b) => (
                <span key={b} className="sh-land-badge">
                  <i className="ri-checkbox-circle-fill" /> {b}
                </span>
              ))}
            </div>
          </div>
          <div className="sh-land-hero-pic">
            <img src={heroPhoto} alt="A person relaxing at home with a cup of tea" />
            <div className="sh-land-float">
              <span className="sh-ico sh-i-teal">
                <i className="ri-shield-check-line" />
              </span>
              <div>
                <b>Plan approved</b>
                <span>Reviewed by your doctor</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---- numbers (demo) ---- */}
      {SHOW_DEMO && (
        <section className="sh-land-stats" aria-label="Sunshine Health in numbers">
          <div className="sh-land-wrap">
            {DEMO_STATS.map((s) => (
              <div key={s.label}>
                <b>{s.value}</b>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ---- how it works ---- */}
      <Section id="how" kicker="How it works" title="From first check-in to a plan, in four steps">
        <ol className="sh-land-steps">
          {HOW_IT_WORKS.map((s, i) => (
            <li key={s.title} className="sh-card">
              <span className="sh-land-num">{i + 1}</span>
              <span className="sh-ico sh-i-main">
                <i className={s.icon} />
              </span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* ---- features ---- */}
      <Section
        id="features"
        className="sh-land-soft"
        kicker="Features"
        title="Care that continues between visits"
        text="Your visit is only the start. Your plan, tasks and check-ins keep you and your doctor in step."
      >
        <div className="sh-land-features">
          {FEATURES.map((f) => (
            <div key={f.title} className="sh-card">
              <span className={`sh-ico sh-i-${f.tone}`}>
                <i className={f.icon} />
              </span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* ---- AI with a doctor ---- */}
      <Section>
        <div className="sh-land-split">
          <img className="sh-land-photo" src={reviewPhoto} alt="A doctor reading notes on a laptop" />
          <div>
            <span className="sh-kicker">AI drafts, doctors decide</span>
            <h2>Less paperwork for your doctor. More attention for you.</h2>
            <p>
              After your chat, AI writes a short summary and a draft plan. Your doctor checks every line, changes what
              needs changing, and approves it. You see the plan only after that.
            </p>
            <ul className="sh-land-checks">
              <li>Scores are counted by fixed rules, never by AI.</li>
              <li>Your doctor marks whether the AI's risk level was right.</li>
              <li>The AI never suggests medication.</li>
            </ul>
          </div>
        </div>
      </Section>

      {/* ---- privacy ---- */}
      <Section
        id="privacy"
        className="sh-land-dark"
        kicker="Privacy and safety"
        title={SHOW_DEMO ? "HIPAA compliant, private by design" : "Private by design"}
        text="Your health data is yours. We built the app to show it only to the people caring for you."
      >
        <div className="sh-land-privacy">
          {PRIVACY_POINTS.map((p) => (
            <div key={p.text}>
              <i className={p.icon} />
              <span>{p.text}</span>
            </div>
          ))}
        </div>
      </Section>

      {/* ---- doctors and reviews (demo) ---- */}
      {SHOW_DEMO && (
        <Section kicker="Our doctors" title="Licensed doctors who listen">
          <div className="sh-land-features">
            {DEMO_DOCTORS.map((d) => (
              <div key={d.name} className="sh-card sh-land-doc">
                <Avatar name={d.name.replace("Dr. ", "")} size={56} />
                <div>
                  <h3>{d.name}</h3>
                  <span className="sh-land-muted">
                    {d.role} · {d.years} years
                  </span>
                  <span className="sh-land-muted">{d.focus}</span>
                  <span className="sh-land-stars">
                    <i className="ri-star-fill" /> {d.rating}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}
      {SHOW_DEMO && (
        <Section className="sh-land-soft" kicker="Stories" title="What patients say">
          <div className="sh-land-features">
            {DEMO_REVIEWS.map((r) => (
              <figure key={r.name} className="sh-card sh-land-review">
                <span className="sh-land-stars" aria-label="5 stars">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <i key={n} className="ri-star-fill" />
                  ))}
                </span>
                <blockquote>"{r.text}"</blockquote>
                <figcaption>
                  <Avatar name={r.name} size={34} /> {r.name}, patient
                </figcaption>
              </figure>
            ))}
          </div>
        </Section>
      )}

      {/* ---- for doctors ---- */}
      <Section id="doctors">
        <div className="sh-land-split sh-land-cta">
          <div>
            <span className="sh-kicker">For doctors</span>
            <h2>Spend your time on patients, not on notes</h2>
            <ul className="sh-land-checks">
              {DOCTOR_POINTS.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <Button type="primary" size="large" onClick={joinAsDoctor}>
              Join as a doctor
            </Button>
          </div>
          <img className="sh-land-photo" src={teamPhoto} alt="A care team talking together" />
        </div>
      </Section>

      {/* ---- questions ---- */}
      <Section id="faq" className="sh-land-soft" kicker="Questions" title="Good to know">
        <Collapse
          className="sh-land-faq"
          accordion
          items={FAQ.map((f, i) => ({ key: String(i), label: f.q, children: <p>{f.a}</p> }))}
        />
      </Section>

      {/* ---- start ---- */}
      <Section>
        <div className="sh-land-final">
          <h2>Ready for your first check-in?</h2>
          <p>It takes about five minutes. Then pick a doctor and a time.</p>
          <Button type="primary" size="large" onClick={() => navigate("/register")}>
            Get started
          </Button>
        </div>
      </Section>

      {/* ---- crisis line: always shown ---- */}
      <div className="sh-land-crisis" role="note">
        <div className="sh-land-wrap">
          <i className="ri-phone-line" />
          <span>
            In crisis or thinking about harming yourself? Call or text <b>988</b> (Suicide &amp; Crisis Lifeline), or
            call <b>911</b>. Sunshine Health is not an emergency service.
          </span>
        </div>
      </div>

      {/* ---- footer ---- */}
      <footer className="sh-land-foot">
        <div className="sh-land-wrap">
          <SunLogo size={26} />
          <nav aria-label="Footer">
            <a href="#how">How it works</a>
            <a href="#privacy">Privacy</a>
            <a href="#faq">FAQ</a>
            <Link to="/login">Log in</Link>
          </nav>
          <span>© {new Date().getFullYear()} Sunshine Health</span>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
