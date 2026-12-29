import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Collapse } from "antd";
import SunLogo from "../../components/theme/SunLogo";
import { Avatar } from "../../components/theme/Blocks";
import chatScreen from "../../Assets/app-screens/chat.png";
import reviewScreen from "../../Assets/app-screens/review.png";
import planScreen from "../../Assets/app-screens/plan.png";
import {
  SHOW_DEMO,
  HOW_IT_WORKS,
  TOUR,
  PRIVACY_POINTS,
  WHAT_TO_EXPECT,
  DOCTOR_POINTS,
  FAQ,
  DEMO_BADGES,
  DEMO_STATS,
  DEMO_PLANS,
  DEMO_REVIEWS,
} from "./landingContent";

// The public landing page (spec B14 and B15, tasks T31 and T32).
// A visitor who is not logged in sees it at "/". Made-up content shows
// only in demo builds (landingContent.js).

// Where to go after the next login ("Join as a doctor" -> Apply Doctor).
export const AFTER_LOGIN_KEY = "afterLogin";

const SCREENS = { chat: chatScreen, review: reviewScreen, plan: planScreen };
const SCREEN_ALT = {
  chat: "The appointment chat between a doctor and a patient",
  review: "A doctor checking the AI's draft summary and plan",
  plan: "A patient's care plan with daily tasks and a weekly check-in",
};

// A screenshot of the app in a simple browser frame.
const Screen = ({ name, className = "" }) => (
  <div className={`sh-land-frame ${className}`}>
    <div className="sh-land-frame-bar" aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
    <div className="sh-land-frame-img">
      <img src={SCREENS[name]} alt={SCREEN_ALT[name]} loading="lazy" />
    </div>
  </div>
);

const Kicker = ({ children }) => <span className="sh-land-kicker">{children}</span>;

const LandingPage = () => {
  const navigate = useNavigate();
  const start = () => navigate("/register");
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
            <a href="#tour">The app</a>
            <a href={SHOW_DEMO ? "#pricing" : "#expect"}>{SHOW_DEMO ? "Pricing" : "What to expect"}</a>
            <a href="#privacy">Privacy</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className="sh-actions">
            <Link to="/login" className="sh-land-login">
              Log in
            </Link>
            <Button type="primary" onClick={start}>
              Get started
            </Button>
          </div>
        </div>
      </header>

      {/* ---- 1. hero ---- */}
      <section className="sh-land-hero">
        <div className="sh-land-wrap sh-land-hero-grid">
          <div className="sh-land-hero-text">
            <Kicker>Mental health care, with a doctor in every step</Kicker>
            <h1>
              Feel better, <span className="sh-land-accent">one small step</span> at a time
            </h1>
            <p>
              Check in, talk to a licensed doctor in a private chat, and follow a plan your doctor approved. AI does the
              paperwork, so your doctor can focus on you.
            </p>
            <div className="sh-actions">
              <Button type="primary" size="large" onClick={start}>
                Get started
              </Button>
              <Button size="large" onClick={joinAsDoctor}>
                Join as a doctor
              </Button>
            </div>
            <ul className="sh-land-badges">
              {(SHOW_DEMO ? DEMO_BADGES : ["Licensed doctors", "Doctor-approved plans", "Private by design"]).map((b) => (
                <li key={b}>
                  <i className="ri-checkbox-circle-fill" /> {b}
                </li>
              ))}
            </ul>
          </div>
          <div className="sh-land-hero-visual">
            <Screen name="plan" />
            <div className="sh-land-float">
              <span className="sh-ico sh-i-teal">
                <i className="ri-shield-check-line" />
              </span>
              <div>
                <b>Plan approved</b>
                <span>by your doctor, not by AI</span>
              </div>
            </div>
          </div>
        </div>
        {SHOW_DEMO && (
          <div className="sh-land-wrap">
            <dl className="sh-land-stats">
              {DEMO_STATS.map((s) => (
                <div key={s.label}>
                  <dt>{s.value}</dt>
                  <dd>{s.label}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </section>

      {/* ---- 2. how it works: one timeline ---- */}
      <section id="how" className="sh-land-sec">
        <div className="sh-land-wrap">
          <div className="sh-land-head">
            <Kicker>How it works</Kicker>
            <h2>From first check-in to a plan, in four steps</h2>
          </div>
          <ol className="sh-land-timeline">
            {HOW_IT_WORKS.map((s, i) => (
              <li key={s.title}>
                <span className="sh-land-dot">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---- 3. the app tour ---- */}
      <section id="tour" className="sh-land-sec sh-land-tour">
        <div className="sh-land-wrap">
          <div className="sh-land-head">
            <Kicker>Inside the app</Kicker>
            <h2>See what you get</h2>
          </div>
          {TOUR.map((t, i) => (
            <div key={t.screen} className={`sh-land-row ${i % 2 ? "sh-land-flip" : ""}`}>
              <Screen name={t.screen} />
              <div>
                <Kicker>{t.kicker}</Kicker>
                <h3>{t.title}</h3>
                <p>{t.text}</p>
                <ul className="sh-land-checks">
                  {t.points.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---- 4. pricing (demo) or what to expect (true) ---- */}
      {SHOW_DEMO ? (
        <section id="pricing" className="sh-land-sec">
          <div className="sh-land-wrap">
            <div className="sh-land-head">
              <Kicker>Pricing</Kicker>
              <h2>Simple prices. Insurance accepted.</h2>
              <p>Most people see a doctor within 48 hours of booking.</p>
            </div>
            <div className="sh-land-plans">
              {DEMO_PLANS.map((p) => (
                <div key={p.name} className={`sh-land-plan ${p.featured ? "sh-land-featured" : ""}`}>
                  {p.featured && <span className="sh-land-popular">Most popular</span>}
                  <h3>{p.name}</h3>
                  <div className="sh-land-price">
                    <b>{p.price}</b> <span>{p.per}</span>
                  </div>
                  <p>{p.text}</p>
                  <ul className="sh-land-checks">
                    {p.points.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                  <Button type={p.featured ? "primary" : "default"} size="large" block onClick={start}>
                    Get started
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <section id="expect" className="sh-land-sec">
          <div className="sh-land-wrap">
            <div className="sh-land-head">
              <Kicker>What to expect</Kicker>
              <h2>Clear times, from booking to plan</h2>
            </div>
            <dl className="sh-land-stats sh-land-expect">
              {WHAT_TO_EXPECT.map((s) => (
                <div key={s.label}>
                  <dt>{s.value}</dt>
                  <dd>{s.label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      )}

      {/* ---- 5. privacy and trust ---- */}
      <section id="privacy" className="sh-land-sec sh-land-dark">
        <div className="sh-land-wrap">
          <div className="sh-land-head">
            <Kicker>Privacy and safety</Kicker>
            <h2>{SHOW_DEMO ? "HIPAA compliant. Private by design." : "Private by design"}</h2>
            <p>Your health data is shown only to the people caring for you.</p>
          </div>
          <div className="sh-land-privacy">
            {PRIVACY_POINTS.map((p) => (
              <div key={p.title}>
                <i className={p.icon} />
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </div>
            ))}
          </div>
          {SHOW_DEMO && (
            <div className="sh-land-quotes" aria-label="What patients say">
              {DEMO_REVIEWS.map((r) => (
                <figure key={r.name}>
                  <blockquote>"{r.text}"</blockquote>
                  <figcaption>
                    <Avatar name={r.name} size={30} /> {r.name}
                    <span className="sh-land-stars" aria-label="5 stars">
                      ★★★★★
                    </span>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ---- 6. questions, and the two ways to start ---- */}
      <section id="faq" className="sh-land-sec">
        <div className="sh-land-wrap sh-land-end">
          <div>
            <Kicker>Questions</Kicker>
            <h2>Good to know</h2>
            <Collapse
              className="sh-land-faq"
              accordion
              items={FAQ.map((f, i) => ({ key: String(i), label: f.q, children: <p>{f.a}</p> }))}
            />
          </div>
          <div className="sh-land-starts">
            <div className="sh-land-start sh-land-start-main">
              <h3>Ready for your first check-in?</h3>
              <p>About five minutes. Then pick a doctor and a time.</p>
              <Button type="primary" size="large" onClick={start}>
                Get started
              </Button>
            </div>
            <div className="sh-land-start">
              <h3>Are you a doctor?</h3>
              <ul className="sh-land-checks">
                {DOCTOR_POINTS.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <Button size="large" onClick={joinAsDoctor}>
                Join as a doctor
              </Button>
            </div>
          </div>
        </div>
      </section>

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
