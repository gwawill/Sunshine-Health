# CLAUDE.md — Sunshine Health

This file has three parts:

1. How to write to the user.
2. How we work.
3. What we have decided about the project so far.

---

## 1. How to write (most important rule)

The user wants **easy English**. Dense or complicated English is hard for them to read.

Write like you are talking to a smart friend who is in a hurry.

**Do this:**

- Say the point first. Then explain.
- Put one idea in each sentence.
- Keep most sentences under about 15 words.
- Use common, everyday words.
- When you use a technical term, explain it in a few plain words.
- Use short paragraphs or simple numbered steps.
- Stop when the point is made.

**Do not do this:**

- Do not join many ideas with commas, dashes and semicolons.
- Do not stack several describing words in a row.
- Do not use fancy words when a simple word works.
- Do not write a clever closing line.

**Example:**

Too hard:

> Running inference per message is cost-inefficient, so we defer the LLM call
> to session completion while retaining a lightweight lexical risk screen.

Easy:

> Calling the LLM on every message costs too much.
> So we call it once, when the chat ends.

This rule applies to chat answers, plans, review notes, code comments and
commit messages.

---

## 2. How we work

- We do **one step at a time**. Each step is one commit.
- All work happens on the **`main` branch**. Do not make a new branch per step.
- Before a step, say what you will do. Do it. Then stop.
- After a step, report what you changed, what you ran, and the result.
  Then give the commit message in a code block, and wait.
- Do not start the next step until the user says go.
- The user commits by hand. **Never run** `git add`, `git commit`,
  `git push` or `git merge`. Reading git state (`git status`, `git diff`,
  `git log`) is fine.
- If a step needs more work than planned, stop and say so.
- **Do not break the current app.** Existing features must keep working.

---

## 3. Project decisions so far

### What the app is today

A doctor appointment booking app.

- `server/` — Node.js, Express, PostgreSQL through Prisma. JavaScript (ES modules).
  MongoDB was replaced in task T02 (see below).
- `client/` — React (Create React App), Ant Design, Redux. JavaScript.
- Roles: patient (normal user), doctor, admin. There is **no on-call doctor**.
- Patients book appointments. Doctors accept or reject them.
  Admins approve doctor applications.
- Appointment status before this work: `pending`, `approved`, `rejected`.
  We added `completed` and `missed` (rule 5 below).

### What we are adding

AI-assisted mental health care, inside clinical workflows, with HIPAA-style
safety. (HIPAA is the US law for protecting health data.)

### Technology rules

- Keep the current backend: **Express**. No FastAPI.
- Database: **PostgreSQL on Supabase**, used through **Prisma**.
  MongoDB is replaced (decided 2026-12-27). We start with an empty database.
  - Supabase is only the database. Do not use Supabase login, storage,
    real-time or its automatic REST API (keep the Data API turned off).
  - Old API answers keep their MongoDB shape (`_id` and so on),
    so the old pages keep working.
- **No Docker. No Terraform.**
- **We never run or manage anything on AWS ourselves** (no ECS, no Parameter
  Store). Supabase hosts its databases on AWS. The user accepted this.
- **Ignore Vercel limits.** The server can run all the time.
- Background work uses **RabbitMQ** (a message queue, a cloud service such as
  CloudAMQP on Google Cloud or Azure) with a separate worker. Added in Phase 4.
- **Socket.IO is for the chat only.** Notifications are not live: they show
  when a page loads, as before (decided 2026-12-27).
- **JavaScript only, like the old project. No TypeScript** (decided
  2026-12-27). New screens are React `.jsx` files in the old pages' style.
  Upgrades follow the old project's stack unless the user says otherwise.
- **No deployment work** (decided 2026-12-28): no PM2, no nginx, no
  release setup, no worker scaling. The server and the worker are started
  by hand.
- Cypress tests (browser tests) come **last**, not first.

### Final business logic (approved 2026-12-26)

The full version is in `spec/spec.md`. This is the short form.
If the two disagree, `spec/spec.md` wins.

1. **Booking needs an assessment.** Every booking needs PHQ-9
   (9 questions, depression) and GAD-7 (7 questions, anxiety).
   - Each answer is 0 to 3. The server scores them in plain code.
     The LLM never makes the score.
   - A patient can reuse an assessment for 14 days. After that, they redo it.
   - The booking is saved as `pending`. **No LLM call at booking.**
2. **Safety check at booking.** High risk means: PHQ-9 question 9
   (self-harm) above 0, or PHQ-9 of 20+, or GAD-7 of 15+.
   - The patient sees the crisis line (988) at once.
   - The booked doctor sees a red "High risk" tag on that booking in their
     list. **No alert is sent at booking** (decided 2026-12-27).
   - The question 9 rule can never be turned off, not even by the admin.
3. **The doctor sees the scores** next to the booking, then accepts or rejects it.
4. **Chat opens only during the booked time**, for an `approved` booking,
   with both people present. An appointment lasts 60 minutes.
   No word-based risk check, because the doctor reads messages live.
5. **The chat ends** when the doctor clicks "Finish", or the time runs out.
   - With messages: status becomes `completed` (new status).
   - With no messages: status becomes `missed` (new status). No LLM call.
6. **After the chat, the LLM runs once**, in the background (RabbitMQ worker).
   - Before the call: remove PHI (name, email, phone and so on).
     Only use an LLM provider that signed a BAA (a HIPAA data agreement).
     Today it is OpenRouter, with fake data only, in development only
     (no BAA). The worker refuses it elsewhere unless `LLM_BAA_SIGNED=true`.
     Log every call in an audit log with the user's role.
   - It returns a summary, a risk score (0–100) and a plan.
     First visit: a new plan. Later visits: changes to the current plan.
   - The server turns the score into low / medium (40+) / high
     (threshold+, default 70).
   - If the call fails 3 times, the doctor writes the summary and plan by hand.
   - When it is ready, the doctor gets a notification:
     "A chat summary is ready to review".
7. **The plan has five parts:** goals, patient tasks, doctor care steps,
   next appointment date, warning signs. The LLM never suggests medication.
8. **The doctor reviews within 24 hours after the chat ends.**
   They approve or edit the summary and plan, and mark the risk level
   right or wrong. Late review: the admin is alerted.
9. **High-risk alerts** come from the after-chat result or a weekly check-in
   (not from booking).
   - Saved in the database first, then sent: in-app notification and email
     (no PHI in email). No live pop-up.
   - For the after-chat result, the doctor's review counts as the
     acknowledgement.
   - The doctor must click "Acknowledge". No click in 15 minutes: sent again.
     No click in 30 minutes: the admin is alerted.
10. **The patient sees a plan only after the doctor approves it.**
11. **Between visits.** The patient ticks off tasks and gets one reminder a day.
    A weekly check-in asks for mood (1–5) and the self-harm question.
    Mood 1 or self-harm above 0 starts a high-risk alert.
    Two missed check-ins in a row: the doctor is told.
12. **Next visit.** The doctor books a follow-up (starts `approved`)
    or refers to another doctor by specialization (starts `pending`;
    the patient picks the time and confirms, see `spec/spec.md` B16;
    a referral that waits gets reminders and can be cancelled, B17).
    The cycle starts again.
13. **Admin.** Approves doctors (as today). Sees the doctors' right/wrong marks.
    Only the admin changes the risk threshold. Sees the audit log,
    overdue reviews and open alerts.
14. **Who sees patient data** (decided 2026-12-29). The current doctor
    (approved the latest plan, has an open booking, or has a summary to
    review) sees everything. A former doctor sees the data up to the day
    another doctor approved a plan, and nothing after. A doctor who never
    treated the patient sees only the scores sent with the booking.
    See `spec/spec.md` B12.
15. **HIPAA safeguards in the app** (decided 2026-12-29). The audit log
    records who opened patient data. The website logs out after 15 minutes
    without activity. See `spec/spec.md` B13.
16. **Public landing page** (decided 2026-12-29). Visitors see a page that
    explains the service. Made-up demo content (reviews, numbers, "HIPAA
    compliant") shows only with `REACT_APP_DEMO_CONTENT=true`, and must be
    removed before launch. See `spec/spec.md` B14. Redesigned with app
    screens and pricing (demo) in T32, see B15.
17. **Sign in with Google or Microsoft** (decided 2026-12-31). Our own
    server does it, not Supabase. Passwords still work. Only an email
    that Google or Microsoft checked is accepted. A new email becomes a
    patient. The admin always uses the password. See `spec/spec.md` B18.

There is **no on-call doctor**. The booked doctor gets alerts first.
The admin is the backup.

### Plan files

- `spec/spec.md` — what and why: rules, user stories, decisions.
- `spec/design.md` — how: processes, data model, API, flows.
- `spec/tasks.md` — the steps, T00 to T37 (T23 and T24 removed). Do them in order.

The old 15-step plan is replaced by `spec/tasks.md`.
