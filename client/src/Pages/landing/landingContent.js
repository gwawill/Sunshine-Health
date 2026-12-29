// Content of the public landing page (spec B14 and B15, tasks T31 and T32).
//
// Two kinds of content:
// - TRUE: what the app really does. Always shown.
// - DEMO: made up, so the demo looks finished (prices, numbers, reviews,
//   access times, the "HIPAA compliant" claim). Shown only when the website
//   is built with REACT_APP_DEMO_CONTENT=true.
//
// BEFORE LAUNCH: turn REACT_APP_DEMO_CONTENT off, and replace or delete
// everything under DEMO with real, checked content.
// People are shown as initials on purpose: stock photos of real people may
// not suggest that those people use or endorse the app.

export const SHOW_DEMO = process.env.REACT_APP_DEMO_CONTENT === "true";

// ---------------------------------------------------------------- TRUE ----

export const HOW_IT_WORKS = [
  { title: "Check in", text: "Two short, standard questionnaires about mood and anxiety. About five minutes." },
  { title: "Book a doctor", text: "Pick a licensed doctor and a time. Your answers go to them with the booking." },
  { title: "Talk in private", text: "Meet your doctor in a private chat at your booked time, for up to 60 minutes." },
  { title: "Follow your plan", text: "Your doctor approves a plan: goals, daily tasks, warning signs, next visit." },
];

// The app tour: one row per screen (Assets/app-screens).
export const TOUR = [
  {
    screen: "chat",
    kicker: "Your visit",
    title: "A private conversation with your doctor",
    text: "Your chat opens at your booked time, when both of you are there. Your doctor reads each message as it arrives.",
    points: ["Private and encrypted", "Up to 60 minutes per visit", "Your doctor already knows your scores"],
  },
  {
    screen: "review",
    kicker: "After your visit",
    title: "AI drafts. Your doctor decides.",
    text: "AI writes a short summary and a draft plan. Your doctor checks every line, changes what needs changing, and approves it.",
    points: [
      "Your name and contact details are removed before any text goes to the AI",
      "Scores are counted by fixed rules, never by AI",
      "The AI never suggests medication",
    ],
  },
  {
    screen: "plan",
    kicker: "Between visits",
    title: "A plan you can follow every day",
    text: "Small daily tasks, a weekly check-in, and the warning signs to watch for. Your doctor sees how you are doing.",
    points: ["One gentle reminder a day", "A weekly mood check-in in a few taps", "Warning signs, written for you"],
  },
];

export const PRIVACY_POINTS = [
  { icon: "ri-lock-2-line", title: "Encrypted", text: "Sensitive health data is encrypted in our database." },
  { icon: "ri-user-unfollow-line", title: "No names to AI", text: "Names, emails and phone numbers are removed first." },
  { icon: "ri-eye-line", title: "Every view logged", text: "Each time a doctor opens your data, it is recorded." },
  { icon: "ri-time-line", title: "Auto log-out", text: "Accounts log out after 15 minutes without activity." },
];

// Shown in place of pricing when demo content is off: true facts only.
export const WHAT_TO_EXPECT = [
  { value: "60 min", label: "per visit, in a private chat" },
  { value: "24 h", label: "for your doctor to review your plan after the visit" },
  { value: "14 days", label: "your questionnaire answers stay valid" },
];

// The trust strip under the hero buttons, when demo content is off.
export const TRUE_STATS = [
  { value: "60 min", label: "private chat visits" },
  { value: "24 h", label: "plan review after the visit" },
  { value: "988", label: "crisis line always shown" },
];

export const DOCTOR_POINTS = [
  "Scores and risk flags arrive with every booking",
  "AI drafts the summary and plan. You approve.",
  "Check-ins, tasks and score trends in one place",
];

export const FAQ = [
  {
    q: "Is this an emergency service?",
    a: "No. If you are in danger or thinking about harming yourself, call or text 988 now, or call 911.",
  },
  {
    q: "Who reads my answers?",
    a: "The doctor you book. Your answers and scores go to them with the booking, so they can prepare.",
  },
  {
    q: "What does the AI do?",
    a: "After a visit, it drafts a short summary and a plan for your doctor. Your doctor changes and approves it. You only see the approved plan.",
  },
  {
    q: "Do I fill in the questionnaires every time?",
    a: "Your answers stay valid for 14 days. After that, we ask again, so your doctor always sees how you are now.",
  },
  {
    q: "Can I change doctors?",
    a: "Yes. Your doctor can refer you to a colleague, and you confirm the new booking.",
  },
];

// ---------------------------------------------------------------- DEMO ----
// Made up. Shown only with REACT_APP_DEMO_CONTENT=true. Remove before launch.

// The trust strip under the hero buttons.
export const DEMO_STATS = [
  { value: "380+", label: "licensed doctors" },
  { value: "4.9/5", label: "visit rating" },
  { value: "24 h", label: "to your first visit" },
  { value: "HIPAA", label: "compliant" },
];

export const DEMO_PLANS = [
  {
    name: "Single visit",
    price: "$50",
    per: "per visit",
    text: "Try it once. Pay only for the visit you book.",
    points: ["Questionnaires and scores", "One 60-minute chat visit", "Doctor-approved plan"],
  },
  {
    name: "Monthly care",
    price: "$129",
    per: "per month",
    featured: true,
    text: "Steady support, with your doctor following your progress.",
    points: ["Two visits a month", "Daily tasks and reminders", "Weekly check-ins seen by your doctor", "Plan updates after every visit"],
  },
  {
    name: "With insurance",
    price: "$0–30",
    per: "typical copay",
    text: "In network with major insurers. We check your cover first.",
    points: ["Everything in Monthly care", "Coverage check before you book", "No surprise bills"],
  },
];

// "avatar" names a drawing in Assets/avatars (never a photo of a real person).
export const DEMO_REVIEWS = [
  { name: "Jordan M.", avatar: "jordan", text: "My doctor already knew how I was feeling when the chat started." },
  { name: "Sam T.", avatar: "sam", text: "The daily tasks are small enough that I actually do them." },
  { name: "Alex R.", avatar: "alex", text: "A real doctor approves the plan. The AI feels like a helper." },
];
