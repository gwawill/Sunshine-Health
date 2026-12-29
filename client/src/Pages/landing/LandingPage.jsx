import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Collapse } from "antd";
import SunLogo from "../../components/theme/SunLogo";
import heroPhoto from "../../Assets/photos/hero-home.jpg";
import chatScreen from "../../Assets/app-screens/chat.png";
import reviewScreen from "../../Assets/app-screens/review.png";
import planScreen from "../../Assets/app-screens/plan.png";
import jordanAvatar from "../../Assets/avatars/jordan.svg";
import samAvatar from "../../Assets/avatars/sam.svg";
import alexAvatar from "../../Assets/avatars/alex.svg";
import "./landing.css";
import {
  SHOW_DEMO,
  HOW_IT_WORKS,
  TOUR,
  PRIVACY_POINTS,
  WHAT_TO_EXPECT,
  TRUE_STATS,
  DOCTOR_POINTS,
  FAQ,
  DEMO_STATS,
  DEMO_PLANS,
  DEMO_REVIEWS,
} from "./landingContent";

// The public landing page (spec B14 and B15, tasks T31 and T32).
// A visitor who is not logged in sees it at "/". Made-up content shows
// only in demo builds (landingContent.js). Styles are in landing.css.

// Where to go after the next login ("Join as a doctor" -> Apply Doctor).
export const AFTER_LOGIN_KEY = "afterLogin";

const SCREENS = { chat: chatScreen, review: reviewScreen, plan: planScreen };
const SCREEN_ALT = {
  chat: "The appointment chat between a doctor and a patient",
  review: "A doctor checking the AI's draft summary and plan",
  plan: "A patient's care plan with daily tasks and a weekly check-in",
};
const AVATARS = { jordan: jordanAvatar, sam: samAvatar, alex: alexAvatar };

// The top bar links, in page order. Each one scrolls to its section.
const NAV = [
  { id: "how", label: "How it works" },
  { id: "tour", label: "The app" },
  SHOW_DEMO ? { id: "pricing", label: "Pricing" } : { id: "expect", label: "What to expect" },
  { id: "privacy", label: "Privacy" },
  { id: "faq", label: "FAQ" },
];

const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// The landing check of the last click, if it has not run yet.
let cancelSettle = () => {};

// Scrolls smoothly to a section. CSS scroll-margin keeps it below the top bar.
const goTo = (e, id) => {
  e.preventDefault();
  if (e.detail > 0) e.currentTarget.blur(); // a mouse click leaves no focus box; the keyboard keeps it
  // A new click wins: the last click's check must not pull the page back.
  cancelSettle();
  const behavior = calm() ? "auto" : "smooth";
  if (id === "top") {
    window.scrollTo({ top: 0, behavior });
    return;
  }
  const section = document.getElementById(id);
  if (!section) return;
  section.scrollIntoView({ behavior, block: "start" });
  // The page can grow during the scroll (for example when the font loads).
  // When the scroll is over, check where the section landed and fix it.
  const settle = () => {
    const off = section.getBoundingClientRect().top - parseFloat(getComputedStyle(section).scrollMarginTop || 0);
    if (Math.abs(off) > 2) section.scrollIntoView({ behavior: "auto", block: "start" });
  };
  // Run it once: when the scroll ends, or after 1.5 s at the latest
  // (no "scrollend" comes if the page was already there).
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    window.removeEventListener("scrollend", once);
    settle();
  };
  window.addEventListener("scrollend", once);
  const timer = setTimeout(once, 1500);
  cancelSettle = () => {
    done = true;
    clearTimeout(timer);
    window.removeEventListener("scrollend", once);
  };
};

// Fades parts in as they scroll into view: class "sh-rv" gets "sh-in".
const useReveal = (rootRef) => {
  useEffect(() => {
    const items = rootRef.current?.querySelectorAll(".sh-rv") ?? [];
    if (!("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("sh-in"));
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add("sh-in");
            io.unobserve(en.target);
          }
        }),
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rootRef]);
};

// Is the page scrolled past the top? Then the top bar turns white.
const useScrolled = () => {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return scrolled;
};

// The phone menu: open or closed. It closes on Escape, on a tap outside
// the top bar, and when the screen gets wide enough for the full top bar.
const PHONE_MENU_MAX = 1020;
const usePhoneMenu = (navRef) => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const onTap = (e) => !navRef.current?.contains(e.target) && setOpen(false);
    const onResize = () => window.innerWidth > PHONE_MENU_MAX && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onTap);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onTap);
      window.removeEventListener("resize", onResize);
    };
  }, [open, navRef]);
  return [open, setOpen];
};

// Props for a part that fades in. "step" staggers items in a row: 0, 1, 2 ...
const rv = (step = 0, extra = "") => ({
  className: `sh-rv ${extra}`.trim(),
  style: { "--d": `${step * 90}ms` },
});

// A screenshot of the app in a simple browser frame.
const Screen = ({ name }) => (
  <div className="sh-land-frame">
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
  const rootRef = useRef(null);
  const navRef = useRef(null);
  const scrolled = useScrolled();
  const [menuOpen, setMenuOpen] = usePhoneMenu(navRef);
  useReveal(rootRef);

  const start = () => navigate("/register");
  const joinAsDoctor = () => {
    sessionStorage.setItem(AFTER_LOGIN_KEY, "/apply-doctor");
    navigate("/register");
  };
  const stats = SHOW_DEMO ? DEMO_STATS : TRUE_STATS;

  return (
    <div className="sh-land" ref={rootRef}>
      {/* ---- top bar: fixed; clear over the photo, white after scrolling ---- */}
      <header ref={navRef} className={`sh-land-nav ${scrolled || menuOpen ? "sh-on" : ""}`}>
        <div className="sh-land-wrap">
          <a href="#top" className="sh-land-brand" aria-label="Sunshine Health home" onClick={(e) => goTo(e, "top")}>
            <SunLogo size={30} />
          </a>
          <nav className="sh-land-links" aria-label="Page sections">
            {NAV.map((n) => (
              <a key={n.id} href={`#${n.id}`} onClick={(e) => goTo(e, n.id)}>
                {n.label}
              </a>
            ))}
          </nav>
          <div className="sh-land-actions">
            <Link to="/login" className="sh-land-login">
              Log in
            </Link>
            <button type="button" className="sh-lbtn sh-lbtn-violet sh-lbtn-sm" onClick={start}>
              Get started
            </button>
            <button
              type="button"
              className="sh-land-burger"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-controls="sh-land-menu"
              onClick={(e) => {
                if (e.detail > 0) e.currentTarget.blur(); // a tap leaves no focus box; the keyboard keeps it
                setMenuOpen((o) => !o);
              }}
            >
              <i className={menuOpen ? "ri-close-line" : "ri-menu-line"} aria-hidden="true"></i>
            </button>
          </div>
        </div>
        {/* phone menu: the same links, under the top bar */}
        {menuOpen && (
          <nav id="sh-land-menu" className="sh-land-menu" aria-label="Page sections">
            {NAV.map((n) => (
              <a
                key={n.id}
                href={`#${n.id}`}
                onClick={(e) => {
                  setMenuOpen(false);
                  goTo(e, n.id);
                }}
              >
                {n.label}
                <i className="ri-arrow-right-s-line" aria-hidden="true"></i>
              </a>
            ))}
            <div className="sh-land-menu-actions">
              <Link to="/login" className="sh-lbtn sh-lbtn-line">
                Log in
              </Link>
              <button type="button" className="sh-lbtn sh-lbtn-violet" onClick={start}>
                Get started
              </button>
            </div>
          </nav>
        )}
      </header>

      {/* ---- 1. hero: the full first screen ---- */}
      <section className="sh-land-hero">
        <div className="sh-land-hero-bg" style={{ backgroundImage: `url(${heroPhoto})` }} aria-hidden="true" />
        <div className="sh-land-wrap sh-land-hero-body">
          <span className="sh-land-kicker sh-up" style={{ "--d": "0ms" }}>
            Online mental health care
          </span>
          <h1 className="sh-up" style={{ "--d": "100ms" }}>
            Care that fits your life, with a doctor in <em>every step</em>
          </h1>
          <p className="sh-up" style={{ "--d": "200ms" }}>
            Check in, talk to a licensed doctor in a private chat, and follow a plan your doctor approved. AI does the
            paperwork, so your doctor can focus on you.
          </p>
          <div className="sh-land-actions sh-up" style={{ "--d": "300ms" }}>
            <button type="button" className="sh-lbtn sh-lbtn-violet" onClick={start}>
              Get started
            </button>
            <button type="button" className="sh-lbtn sh-lbtn-ghost" onClick={joinAsDoctor}>
              Join as a doctor
            </button>
          </div>
          <ul className="sh-land-trust sh-up" style={{ "--d": "420ms" }}>
            {stats.map((s) => (
              <li key={s.label}>
                <b>{s.value}</b> {s.label}
              </li>
            ))}
          </ul>
        </div>
        <a href="#how" className="sh-land-down" aria-label="Scroll to how it works" onClick={(e) => goTo(e, "how")}>
          <i className="ri-arrow-down-line" />
        </a>
      </section>

      {/* ---- 2. how it works: one timeline ---- */}
      <section id="how" className="sh-land-sec">
        <div className="sh-land-wrap">
          <div {...rv(0, "sh-land-head-c")}>
            <Kicker>How it works</Kicker>
            <h2>From first check-in to a plan, in four steps</h2>
          </div>
          <ol className="sh-land-timeline">
            {HOW_IT_WORKS.map((s, i) => (
              <li key={s.title} {...rv(i + 1)}>
                <span className="sh-land-dot">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---- 3. the app tour ---- */}
      <section id="tour" className="sh-land-sec sh-land-soft">
        <div className="sh-land-wrap">
          <div {...rv()}>
            <Kicker>Inside the app</Kicker>
            <h2>See what you get</h2>
          </div>
          {TOUR.map((t, i) => (
            <div key={t.screen} className={`sh-land-row ${i % 2 ? "sh-land-flip" : ""}`}>
              <div {...rv(0, i % 2 ? "sh-rv-right" : "sh-rv-left")}>
                <Screen name={t.screen} />
              </div>
              <div {...rv(2)}>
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
            <div {...rv(0, "sh-land-head")}>
              <div>
                <Kicker>Pricing</Kicker>
                <h2>
                  Simple prices.
                  <br />
                  Insurance accepted.
                </h2>
              </div>
              <p>Most people see a doctor within 24 hours of booking.</p>
            </div>
            <div className="sh-land-plans">
              {DEMO_PLANS.map((p, i) => (
                <div key={p.name} {...rv(i, `sh-land-plan sh-lift ${p.featured ? "sh-land-featured" : ""}`)}>
                  {p.featured && <span className="sh-land-popular">Most popular</span>}
                  <h3>{p.name}</h3>
                  <div className="sh-land-price">
                    <b>{p.price}</b>
                    <span>{p.per}</span>
                  </div>
                  <p>{p.text}</p>
                  <ul className="sh-land-checks">
                    {p.points.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className={`sh-lbtn ${p.featured ? "sh-lbtn-white" : "sh-lbtn-line"}`}
                    onClick={start}
                  >
                    Get started
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <section id="expect" className="sh-land-sec">
          <div className="sh-land-wrap">
            <div {...rv(0, "sh-land-head")}>
              <div>
                <Kicker>What to expect</Kicker>
                <h2>Clear times, from booking to plan</h2>
              </div>
            </div>
            <dl className="sh-land-expect">
              {WHAT_TO_EXPECT.map((s, i) => (
                <div key={s.label} {...rv(i, "sh-lift")}>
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
          <div {...rv(0, "sh-land-head")}>
            <div>
              <Kicker>Privacy and safety</Kicker>
              <h2>
                {SHOW_DEMO ? (
                  <>
                    HIPAA compliant.
                    <br />
                    Private by design.
                  </>
                ) : (
                  "Private by design"
                )}
              </h2>
            </div>
            <p>Your health data is shown only to the people caring for you.</p>
          </div>
          <div className="sh-land-privacy">
            {PRIVACY_POINTS.map((p, i) => (
              <div key={p.title} {...rv(i)}>
                <span className="sh-land-ic">
                  <i className={p.icon} />
                </span>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </div>
            ))}
          </div>
          {SHOW_DEMO && (
            <div className="sh-land-quotes" aria-label="What patients say">
              {DEMO_REVIEWS.map((r, i) => (
                <figure key={r.name} {...rv(i, "sh-lift")}>
                  <span className="sh-land-stars" aria-label="5 stars">
                    ★★★★★
                  </span>
                  <blockquote>"{r.text}"</blockquote>
                  <figcaption>
                    <img src={AVATARS[r.avatar]} alt="" />
                    <span>
                      <b>{r.name}</b>
                      Patient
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
          <div {...rv()}>
            <Kicker>Questions</Kicker>
            <h2>Good to know</h2>
            <Collapse
              className="sh-land-faq"
              accordion
              ghost
              expandIconPosition="end"
              items={FAQ.map((f, i) => ({ key: String(i), label: f.q, children: <p>{f.a}</p> }))}
            />
          </div>
          <div className="sh-land-starts">
            <div {...rv(1, "sh-land-start sh-land-start-main sh-lift")}>
              <h3>Ready for your first check-in?</h3>
              <p>About five minutes. Then pick a doctor and a time.</p>
              <button type="button" className="sh-lbtn sh-lbtn-white" onClick={start}>
                Get started
              </button>
            </div>
            <div {...rv(2, "sh-land-start sh-lift")}>
              <h3>Are you a doctor?</h3>
              <ul className="sh-land-checks">
                {DOCTOR_POINTS.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <button type="button" className="sh-lbtn sh-lbtn-line" onClick={joinAsDoctor}>
                Join as a doctor
              </button>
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
          <a href="#top" className="sh-land-brand" aria-label="Back to top" onClick={(e) => goTo(e, "top")}>
            <SunLogo size={26} />
          </a>
          <nav aria-label="Footer">
            {NAV.map((n) => (
              <a key={n.id} href={`#${n.id}`} onClick={(e) => goTo(e, n.id)}>
                {n.label}
              </a>
            ))}
            <Link to="/login">Log in</Link>
          </nav>
          <span>© {new Date().getFullYear()} Sunshine Health</span>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
