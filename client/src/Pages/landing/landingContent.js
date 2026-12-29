// Content of the public landing page (spec B14, task T31).
//
// Two kinds of content:
// - TRUE: what the app really does. Always shown.
// - DEMO: made up, so the demo looks finished (reviews, doctors, numbers,
//   the "HIPAA compliant" claim). Shown only when the website is built with
//   REACT_APP_DEMO_CONTENT=true.
//
// BEFORE LAUNCH: turn REACT_APP_DEMO_CONTENT off, and replace or delete
// everything under DEMO with real, checked content.
// Doctor and patient pictures are initials on purpose: stock photos of real
// people may not suggest that those people use or endorse the app.

export const SHOW_DEMO = process.env.REACT_APP_DEMO_CONTENT === "true";

// ---------------------------------------------------------------- TRUE ----

export const HOW_IT_WORKS = [
  {
    icon: "ri-survey-line",
    title: "Check in",
    text: "Answer two short, standard questionnaires about mood and anxiety. It takes about five minutes.",
  },
  {
    icon: "ri-calendar-check-line",
    title: "Book a doctor",
    text: "Pick a licensed doctor and a time that suits you. Your answers go to them with the booking.",
  },
  {
    icon: "ri-chat-smile-3-line",
    title: "Talk in private",
    text: "Meet your doctor in a private chat at your booked time. The visit lasts up to 60 minutes.",
  },
  {
    icon: "ri-heart-pulse-line",
    title: "Follow your plan",
    text: "Get a plan your doctor approved: goals, small daily tasks, warning signs and your next visit.",
  },
];

export const FEATURES = [
  {
    icon: "ri-stethoscope-line",
    tone: "main",
    title: "A doctor decides, always",
    text: "AI drafts a summary and a plan after each visit. Your doctor reads it, edits it and approves it. Nothing reaches you without them.",
  },
  {
    icon: "ri-shield-check-line",
    tone: "teal",
    title: "Safety built in",
    text: "Answers that point to a crisis show the 988 line at once and flag the booking for your doctor.",
  },
  {
    icon: "ri-task-line",
    tone: "gold",
    title: "Small steps every day",
    text: "Tick off your tasks and get one gentle reminder a day, so your plan turns into habits.",
  },
  {
    icon: "ri-emotion-line",
    tone: "peach",
    title: "Weekly check-ins",
    text: "Tell us how your week went in a few taps. Your doctor sees how you are doing between visits.",
  },
  {
    icon: "ri-line-chart-line",
    tone: "main",
    title: "Progress you can see",
    text: "Your doctor follows your scores and tasks over time, so each visit starts where the last one ended.",
  },
  {
    icon: "ri-capsule-line",
    tone: "teal",
    title: "No AI medication advice",
    text: "The AI never suggests medication. Treatment decisions stay with your doctor.",
  },
];

export const PRIVACY_POINTS = [
  { icon: "ri-lock-2-line", text: "Sensitive health data is encrypted in our database." },
  { icon: "ri-user-unfollow-line", text: "Your name, email and phone are removed before any text goes to the AI." },
  { icon: "ri-eye-line", text: "Every time a doctor opens your data, it is written to an audit log." },
  { icon: "ri-time-line", text: "Accounts log out by themselves after 15 minutes without activity." },
  { icon: "ri-user-heart-line", text: "Only your current doctor sees your full history." },
];

export const DOCTOR_POINTS = [
  "Scores and risk flags arrive with every booking.",
  "AI drafts the visit summary and plan. You review and approve.",
  "Track patients' check-ins, tasks and score trends in one place.",
  "Book follow-ups or refer to a colleague in a few clicks.",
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
    q: "Do I need to fill in the questionnaires every time?",
    a: "Your answers stay valid for 14 days. After that, we ask again, so your doctor always sees how you are now.",
  },
  {
    q: "Can I change doctors?",
    a: "Yes. Your doctor can refer you to a colleague, and you confirm the new booking.",
  },
];

// ---------------------------------------------------------------- DEMO ----
// Made up. Shown only with REACT_APP_DEMO_CONTENT=true. Remove before launch.

export const DEMO_BADGES = ["HIPAA compliant", "Licensed doctors", "Doctor-approved plans"];

export const DEMO_STATS = [
  { value: "12,400+", label: "Check-ins completed" },
  { value: "380+", label: "Licensed doctors" },
  { value: "4.9 / 5", label: "Average visit rating" },
  { value: "< 24 h", label: "From visit to approved plan" },
];

export const DEMO_DOCTORS = [
  { name: "Dr. Elena Park", role: "Psychiatrist", years: 12, rating: "4.9", focus: "Depression, anxiety" },
  { name: "Dr. Marcus Hale", role: "Clinical psychologist", years: 9, rating: "4.8", focus: "Stress, burnout" },
  { name: "Dr. Priya Nair", role: "Psychiatrist", years: 15, rating: "5.0", focus: "Mood disorders" },
];

export const DEMO_REVIEWS = [
  {
    name: "Jordan M.",
    text: "Booking took two minutes, and my doctor already knew how I was feeling when the chat started.",
  },
  {
    name: "Sam T.",
    text: "The daily tasks are small enough that I actually do them. Three weeks in, I sleep better.",
  },
  {
    name: "Alex R.",
    text: "I like that a real doctor approves the plan. The AI part feels like a helper, not a replacement.",
  },
];
