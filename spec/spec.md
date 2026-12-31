# Spec — AI-assisted mental health care

Status: Approved by the user on 2026-12-26
Date: 2026-12-26. Updated 2026-12-27: MongoDB replaced by PostgreSQL on Supabase.
Also 2026-12-27: no alert at booking, and no live notifications (see B10).
Other files: `design.md` (how we build it), `tasks.md` (the steps)

This file says **what** the app must do and **why**.
Part A holds the rules for every step. Part B holds the features.
`design.md` and `tasks.md` must follow both parts.

---

# Part A — Project rules

These rules apply to every step. If anything else disagrees, the rule wins.
Change them only when the user agrees.

## A1. Do not break the current app

- These features work today and must keep working after every step:
  - register and log in
  - apply as a doctor, and admin approves or rejects
  - patient books an appointment after the availability check
  - doctor accepts or rejects an appointment
  - notifications: see, mark as seen, delete seen
  - admin lists users and doctors
- Old JavaScript pages stay. We add to them. We do not rewrite them.
- New database fields are optional, or have a default.
  Old records must still load.
- Old API answers keep their shape (for example `_id`, `doctorInfo`,
  `unSeenNotifications`), so the old pages keep working on PostgreSQL.

## A2. Code decides. The LLM only drafts.

- Scores (PHQ-9, GAD-7) are calculated in plain code. Never by the LLM.
- Safety rules are plain code. The PHQ-9 question 9 rule can never be turned off.
- The LLM writes drafts: a summary, a risk score and a plan.
- A doctor approves every draft before the patient sees it.
- The LLM never suggests medication.

## A3. Protect health data (HIPAA-style)

- PHI (personal health information, such as name, email, phone) is removed
  before any call to an outside service.
- We only send data to an LLM provider that has signed a BAA
  (a HIPAA data agreement). The worker refuses to run otherwise.
- Sensitive text is encrypted before it is saved
  (chat messages, answers, summaries, plans, notes).
- Every LLM call is written to an audit log, with the user's role.
  The audit log never holds PHI or the prompt text.
- Emails and server logs never contain PHI.
  An email says "log in to see it", nothing more.
- Every route checks the user's role. A user only sees their own data.
  A doctor sees a patient's data only from their own time of care
  (B12, item 1).
- Only our server reaches the database. Supabase's automatic public API
  is turned off, and every table has Row Level Security on as a second lock.

## A4. An alert can never fail silently

- An alert is saved in the database first. Then it is sent.
- An alert stays open until a person acknowledges it.
- If nobody acknowledges it in time, it is sent again, then the admin is told.
- Every send and every acknowledgement is logged.

## A5. The app is not an emergency service

- When a patient is high risk, the patient sees a crisis line (988 in the US)
  at once. We never wait for a doctor before showing it.

## A6. Technology limits

- Backend stays Express. JavaScript, ES modules.
- Database: PostgreSQL hosted on Supabase, used through Prisma.
  Supabase is only the database. We do not use its login, storage or
  real-time features. MongoDB is replaced (decided 2026-12-27).
- Background work uses RabbitMQ and a separate worker process.
- The chat uses Socket.IO (live messages). Nothing else is live:
  notifications show when a page loads, as before.
- All code we write is JavaScript, like the old project. No TypeScript
  (decided 2026-12-27). New screens are React `.jsx` files in the same
  style as the old pages.
- Not allowed: Docker, Terraform, FastAPI.
- We never run or manage anything on AWS ourselves (no ECS, no Parameter
  Store). Supabase hosts its databases on AWS. The user accepted this.
- Ignore Vercel limits. The server runs all the time.

## A7. How we work

- One step at a time. One step is one commit.
- All work happens on the `main` branch. No new branches.
- Say what the step will do. Do it. Report. Give the commit message. Stop.
- The user commits by hand. Claude never runs `git add`, `git commit`,
  `git push` or `git merge`.
- If a step needs more work than planned, stop and say so.
- Never report a check as passed unless it was actually run.

## A8. Testing

- Every piece of logic (scoring, safety rules, PHI removal, encryption,
  alert timers) gets unit tests with the Node test runner (`node --test`).
- Each step ends with a manual check of the features in rule A1.
- Cypress browser tests come last.

## A9. Writing

- Docs, comments and commit messages use plain English.
- One idea per sentence. Short sentences. Common words.

---

# Part B — Features

## B1. Summary

Sunshine Health is a doctor booking app today.
We add mental health care with AI help, inside the doctor's normal work.

- The patient fills in two short questionnaires when booking.
- The server scores them. High risk shows the patient the crisis line at once,
  and a red "High risk" tag in the doctor's list.
- The patient and doctor chat during the appointment.
- After the chat, the LLM runs once. It drafts a summary, a risk score and a plan.
- The doctor checks and approves the draft.
- The patient follows the plan between visits, with tasks and weekly check-ins.
- The admin watches safety and tunes the risk threshold.

## B2. Who uses the app

| Role | What they do |
| --- | --- |
| Patient | Books, fills in assessments, chats, follows the plan |
| Doctor | Accepts bookings, chats, approves plans, handles alerts |
| Admin | Approves doctors, watches safety, sets the risk threshold, backup for alerts |

There is no on-call doctor. The booked doctor gets alerts first.
The admin is the backup.

## B3. Words used in this spec

- **PHQ-9**: 9 questions about depression. Each answer is 0 to 3. Total 0 to 27.
- **GAD-7**: 7 questions about anxiety. Each answer is 0 to 3. Total 0 to 21.
- **Question 9**: the PHQ-9 question about self-harm.
- **PHI**: personal health information. Name, email, phone, address and so on.
- **BAA**: a HIPAA data agreement signed by an outside provider.
- **Session analysis**: the one LLM call after a chat.
- **Acknowledge**: a person clicks a button to say "I have seen this alert".

## B4. The journey (overview)

1. Sign up and doctor approval. No change.
2. Patient books and fills in PHQ-9 and GAD-7.
3. Server scores them. High risk: crisis line for the patient, red tag for the doctor.
4. Doctor sees the scores and accepts or rejects the booking.
5. Chat during the booked time.
6. Chat ends. Appointment becomes `completed`. The LLM runs once.
7. Doctor reviews the draft within 24 hours.
8. Patient sees the approved plan.
9. Patient works on the plan. Weekly check-ins.
10. Doctor books the next visit or refers. The cycle repeats.

The admin watches all of this (story 10).

---

## B5. User stories

Priority: P1 must ship first. P2 next. P3 last.

### Story 1 — Assessment at booking (P1)

The patient answers PHQ-9 and GAD-7 when booking.
So the doctor knows how the patient is before the visit.

Acceptance:

1. Given a patient with no assessment in the last 14 days,
   when they book, then they must fill in PHQ-9 and GAD-7 first.
2. Given a patient with an assessment from the last 14 days,
   when they book, then it is reused and they skip the form.
3. Given answers are sent, then the server scores them in code
   and gives each total a label.
4. Given any answer is outside 0 to 3, or a question is missing,
   then the server rejects the assessment.
5. Given a booking is made, then it is saved as `pending`
   and the patient gets an answer at once. No LLM call happens.

Score labels:

| PHQ-9 total | Label | GAD-7 total | Label |
| --- | --- | --- | --- |
| 0–4 | Minimal | 0–4 | Minimal |
| 5–9 | Mild | 5–9 | Mild |
| 10–14 | Moderate | 10–14 | Moderate |
| 15–19 | Moderately severe | 15–21 | Severe |
| 20–27 | Severe | | |

### Story 2 — Safety check at booking (P1)

High risk must get help fast, even before the doctor sees it.

Acceptance:

1. Given question 9 is above 0, then the assessment is high risk.
2. Given PHQ-9 is 20 or more, or GAD-7 is 15 or more,
   then the assessment is high risk.
3. Given high risk, then the patient sees the crisis line (988) at once.
4. Given high risk, then the booked doctor sees a red "High risk" tag on that
   booking in their list (story 3). No alert is sent at booking.
5. The question 9 rule cannot be changed by anyone, including the admin.

### Story 3 — Doctor sees the assessment (P1)

Acceptance:

1. Given a doctor opens their appointments,
   then each booking shows the PHQ-9 and GAD-7 totals, labels and a risk flag.
2. Given the patient was seen before,
   then the doctor also sees the current approved plan and the score trend.
3. The doctor accepts or rejects the booking, as today.
4. A doctor only sees their own patients' data. Who counts as the
   patient's doctor: B12, item 1.

### Story 4 — Chat during the appointment (P1)

Acceptance:

1. Given an `approved` booking, then the chat opens only during the booked time.
2. Given only one person has joined, then messages cannot be sent yet.
   The screen says "waiting for the other person".
3. Messages arrive live for both people.
4. Messages are encrypted before they are saved.
5. There is no word-based risk check during the chat.
   The doctor reads the messages live.
6. The chat ends when the doctor clicks "Finish", or when the time runs out.
7. Given the chat ended, then the appointment becomes `completed`.
8. Given the time ran out and no message was ever sent,
   then the appointment becomes `missed` and no LLM call happens.

### Story 5 — Session analysis by the LLM (P1)

One LLM call per appointment. It runs in the background after the chat.

Acceptance:

1. Given an appointment becomes `completed`, then one analysis job is queued.
2. Before the call, PHI is removed from everything sent.
3. The call only goes to a provider with a signed BAA.
4. The LLM gets: the scores and labels, the chat (with PHI removed),
   the current approved plan if one exists, and the doctor's specialization.
5. The LLM returns:
   - a short summary,
   - a risk score from 0 to 100, with short reasons,
   - a plan: a new plan on the first visit, or changes to the current plan later.
6. The plan has five parts: goals, patient tasks, doctor care steps,
   next appointment (in days), warning signs.
7. The plan never contains medication. If medication words are found,
   the draft is flagged for the doctor.
8. The server turns the risk score into a level:
   low (below 40), medium (40 up to the threshold), high (threshold and above).
   The admin sets the threshold. Default is 70.
9. Every call is written to the audit log, with the user's role.
10. Given the call fails, then it is retried 3 times.
    Given it still fails, then the doctor is told and writes the summary
    and plan by hand. Nothing else is blocked.
11. Given the analysis is ready, then the doctor gets a notification:
    "A chat summary is ready to review".

### Story 6 — Doctor reviews the result (P1)

Acceptance:

1. The doctor sees the draft summary, risk level and plan side by side.
2. The doctor can approve as is, or edit and then approve.
3. The doctor marks the risk level as "right" or "wrong".
4. The review is due 24 hours after the chat ends.
   Given it is not done by then, the admin is alerted.
5. Given the risk level is high, then the doctor's review counts as the
   acknowledgement of that alert (story 7).
   The normal resend and admin timers still apply.
6. Given the plan is approved, then it becomes the patient's current plan.
   The old plan is kept as history.

### Story 7 — High-risk alerts (P1)

An alert starts from: a high-risk session analysis, or a high-risk weekly
check-in. There is no alert at booking (decision B10).

Acceptance:

1. The alert is saved in the database before it is sent.
2. The doctor gets an in-app notification and an email.
   There is no live pop-up (decision B10).
3. For a session analysis, the doctor's review also counts as acknowledging (story 6).
4. The email holds no PHI. It says "you have a high-risk alert, please log in".
5. The doctor clicks "Acknowledge". That click is the proof it was seen.
6. No acknowledgement after 15 minutes: the alert is sent again.
7. No acknowledgement after 30 minutes: the admin is alerted.
   The admin must acknowledge it too.
8. Every send and acknowledgement is logged.
9. Timers survive a server restart.

### Story 8 — Patient sees and follows the plan (P2)

Acceptance:

1. The patient only sees a plan after the doctor approves it.
2. The patient gets a notification when a new plan is ready.
3. The patient can tick off tasks.
4. The patient gets one reminder a day while tasks are open.
5. Once a week the patient does a check-in: mood from 1 to 5,
   and the self-harm question (0 to 3).
6. Given mood is 1, or the self-harm answer is above 0,
   then a high-risk alert starts (story 7) and the patient sees the crisis line.
7. Given the patient misses two check-ins in a row,
   then the doctor is told the patient has stopped engaging.

### Story 9 — Follow-up and referral (P2)

Acceptance:

1. The doctor can book the next visit from the review screen.
   It is created as `approved`. The patient is told.
2. The doctor can refer the patient to another doctor by specialization.
   A `pending` booking is made with the new doctor, with no time yet.
   The patient picks the time and confirms it (B16).
   If they do not, they get reminders, the doctor is told, and the doctor
   can cancel the referral (B17).
3. The new doctor sees the scores and the current plan.
   When the new doctor approves a plan, the first doctor's view of the
   patient's data stops at that moment (B12, item 1).
4. Before the next visit, the patient redoes PHQ-9 and GAD-7
   if the last one is older than 14 days.

### Story 10 — Admin safety dashboard (P2)

Acceptance:

1. The admin sees how often doctors marked the risk level right or wrong,
   for each risk level.
2. Only the admin can change the risk threshold. Each change is logged.
3. The question 9 rule is shown as locked.
4. The admin sees the audit log, overdue reviews and open alerts.
5. The admin can acknowledge an escalated alert.

### Story 11 — Doctor sees progress (P3)

Acceptance:

1. The doctor sees PHQ-9 and GAD-7 trends over time for each patient.
2. The doctor sees check-in moods and how many tasks are done.

### Story 12 — Speed (P3)

Acceptance:

1. The busiest endpoints are measured before and after caching and indexes.
   The p95 time (95 of 100 requests are faster than this) is written down.

### Story 13 — Browser tests (P3, last)

Acceptance:

1. Cypress covers: booking with assessment, chat and finish, AI summary,
   doctor review, patient plan view, high-risk alert.

### Story 14 — Sign in with Google or Microsoft (P3)

A person can sign in with their Google (Gmail) or Microsoft (Outlook)
account instead of a password (decision B18).

Acceptance:

1. Login and Register show "Continue with Google" and
   "Continue with Microsoft". Email and password login still works.
2. A new email creates a patient account with no password.
3. A known email signs in to that account, but only when Google or
   Microsoft says the email was checked.
4. The admin cannot sign in this way.
5. After sign-in, the person has the same login token, roles and
   15-minute auto logout as a password login.

---

## B6. Functional requirements

- **FR-001** Score PHQ-9 and GAD-7 in server code only.
- **FR-002** Reuse an assessment for 14 days after it was made.
- **FR-003** Question 9 above 0 is always high risk. It cannot be configured.
- **FR-004** PHQ-9 of 20 or more, or GAD-7 of 15 or more, is high risk at booking.
- **FR-005** Show the crisis line to the patient whenever their input is high risk.
- **FR-006** No LLM call at booking.
- **FR-007** Chat opens only for `approved` bookings, only during the booked time,
  only when both people are present.
- **FR-008** The doctor or the time limit ends the chat.
- **FR-009** New statuses: `completed` and `missed`.
- **FR-010** One LLM call per completed appointment, in a background worker.
- **FR-011** Remove PHI before any outside call.
- **FR-012** Only call providers marked as BAA-signed.
- **FR-013** Audit log for every LLM call, with the user's role. No PHI in it.
- **FR-014** Encrypt sensitive text fields before saving.
- **FR-015** Plans have five parts and never contain medication.
- **FR-016** The patient sees only approved plans.
- **FR-017** Review is due 24 hours after the chat ends. Late: alert the admin.
- **FR-018** Alerts: save first, send, resend at 15 minutes, admin at 30 minutes.
- **FR-019** Emails never contain PHI.
- **FR-020** Every route checks the user's role and ownership of the data.
- **FR-021** Daily task reminders, weekly check-in, disengagement notice.
- **FR-022** Doctor can book a follow-up or refer by specialization.
  On a referral, the patient picks the time (B16).
- **FR-023** Admin sets the risk threshold. Changes are logged.
- **FR-024** All current features keep working (rule A1).
- **FR-025** Sign in with Google or Microsoft. Accept only a checked
  email. Never for the admin. Our own server does it, not Supabase.

## B7. Success measures

- **SC-001** A booking with an assessment answers in under 1 second.
- **SC-002** A high-risk alert's notification and email go out within 1 minute.
- **SC-003** No alert stays unacknowledged for over 30 minutes without the admin knowing.
- **SC-004** The session analysis is ready within 5 minutes of the chat ending.
- **SC-005** No PHI is found in any LLM request in the PHI test set.
- **SC-006** All current features pass the manual check after every step.

## B8. Out of scope

- Video or voice calls.
- Medication and prescriptions.
- Payments.
- Mobile apps.
- An on-call doctor role.
- Deployment: production servers, process managers (PM2), nginx,
  releases with no downtime, and worker scaling (decided 2026-12-28).

## B9. Decisions (confirmed)

Claude proposed these defaults. The user accepted all of them on 2026-12-26.

1. **Which bookings need an assessment.** Default: every booking,
   because the app becomes a mental health app.
   The other choice: only doctors in a mental health department.
2. **Appointment length.** Default 60 minutes. This matches today's
   availability check, which blocks one hour around each booking.
3. **Who ends the chat.** Default: only the doctor clicks "Finish".
   The patient can leave, but that does not end it.
4. **`missed` status.** Used when the time runs out and nobody sent a message.
5. **Alert timers.** Resend at 15 minutes, admin at 30 minutes.
6. **Disengagement.** Two missed weekly check-ins in a row.
7. **Severe scores.** PHQ-9 20+ or GAD-7 15+ is high risk at booking.
8. **Weekly check-in.** Mood 1–5 plus the self-harm question.
9. **Reminders.** One reminder a day while tasks are open.
10. **Risk threshold.** Default 70 out of 100. Medium starts at 40.
11. **Follow-up booking.** A follow-up the doctor books starts as `approved`.

## B10. Decisions (2026-12-27)

The user made these changes after T08:

1. **No alert at booking.** A high-risk check-in shows the patient the
   crisis line, and shows the doctor a red "High risk" tag in their list.
   That is enough at booking.
2. **No live notifications.** Notifications show when a page loads, as
   before. The live connection (Socket.IO) is used only for the chat.
   Alerts are sent as an in-app notification and an email.
3. **After the chat:** the LLM runs, then the doctor gets a notification
   "A chat summary is ready to review". After the doctor approves, the
   patient gets "Your plan is ready".
4. **Only the doctor ends the chat** (confirms B9 decision 3).
5. **RabbitMQ is a cloud service** (for example CloudAMQP, on Google Cloud
   or Azure). It is added in Phase 4, where the AI job needs it.
6. **The AI provider is OpenRouter**, for development only. It has not
   signed a HIPAA agreement (BAA), so it gets only fake data. Outside
   development the worker refuses it unless `LLM_BAA_SIGNED=true` is set
   with a real signed agreement. Before real patients, switch to a
   provider that signs a BAA (or a self-hosted model).

## B11. Decisions (2026-12-28)

1. **No deployment work.** The old tasks T23 (PM2, a separate timer
   process, worker scaling) and T24 (blue/green release) are removed.
   The app runs as two processes started by hand: the server (with its
   timers) and the worker. Deployment is out of scope (B8).
2. **Real provider checks** (planned as T27). A doctor application needs
   an NPI (the public 10-digit US provider number) and a state license
   (type, state, number, expiry). The server checks the NPI against the
   public NPI Registry: active, a person, same last name, same license.
   The admin still approves, and checks the license on the state board's
   website. An expired license hides the doctor from booking.
   Many mental health providers are not doctors (psychologists,
   counselors, social workers), so the license type is a choice.

## B12. Decisions (2026-12-29)

1. **Who may see a patient's data** (planned as T28).
   This is our access policy. HIPAA does not fix one rule here: its
   "minimum necessary" rule does not apply to sharing for treatment
   (45 CFR 164.502(b)(2)(i)). It asks each clinic to write its own policy,
   follow it, and record who opened what (our audit log). We choose:
   a doctor sees the data from their own time of care, and nothing after.
   Before this, any doctor with any booking with a patient saw all of that
   patient's data forever, even after a hand-off or a rejection.
   - **Current doctor.** Sees all of the patient's data, old and new.
     The current doctor is any of these:
     1. the doctor who approved the patient's latest plan;
     2. a doctor with an open booking with the patient: `pending` or
        `approved`, and not yet ended. A referral counts only after the
        patient confirms it;
     3. a doctor with a chat summary of the patient still waiting for
        their review.
   - **Former doctor.** A doctor who treated the patient (held a visit or
     approved a plan) but is no longer current. Sees everything dated up to
     the end of their care, and nothing after it. Their care ends when
     another doctor approves a plan for the patient. This covers the score
     trend, the weekly check-ins (mood), the plans, the task ticks and the
     progress page.
   - **Never treated.** A doctor whose booking with the patient was
     rejected, or never accepted, or whose referral was not confirmed.
     Sees only the scores sent with that booking.
   - A doctor always keeps their own records: their bookings, the chats
     they held and the reviews they wrote.
   - So during a hand-off, both doctors see everything. When the new
     doctor approves a plan, the first doctor's view stops at that moment.
     If the first doctor gets an open booking with the patient again,
     they are current again.
   - The admin's access does not change.

## B13. Decisions (2026-12-29, later)

The HIPAA Security Rule asks for safeguards inside our own app
(45 CFR 164.312). BAAs with other companies do not cover these.
Two were missing.

1. **Log who opened patient data** (planned as T29). HIPAA requires audit
   controls. Today the audit log records changes, but not who looked.
   - Every time a doctor or admin opens a patient's data, the audit log
     gets one line: who (user and role), which patient, what kind of data,
     and when. Never the data itself.
   - Covered: the progress page, a booking's scores, a booking's plan,
     a chat history, and a chat summary.
   - A patient opening their own data is not logged.
   - The admin can filter the audit log by patient, to see who opened
     that patient's data.
2. **Log out after no activity** (planned as T30). HIPAA asks for
   automatic log-off.
   - After 15 minutes with no mouse or keyboard use, the website logs the
     user out and says why.
   - A login token works for 30 minutes. While the user is active, the
     website gets a new one, so active users are not logged out.
     A stolen token stops working within 30 minutes.
   - An open chat counts as activity.
   - The 15 and 30 minutes can be changed in `.env`.

## B14. Decisions (2026-12-29, landing page)

The app had no public page. A visitor saw only a login form, so the
project looked like a practice app. We add a public landing page that
explains the service and earns trust (planned as T31).

1. **Who sees it.** A visitor who is not logged in sees the landing page
   at `/`. A logged-in user sees their home page, as today.
2. **What it holds.** A top part with the main message and two buttons
   ("Get started" for patients, "Join as a doctor"). How it works, in four
   steps. Features. Trust and privacy (the AI only drafts, a doctor always
   decides). Sample doctors, patient reviews and a few numbers. Questions
   and answers. A footer with the 988 crisis line.
3. **Demo content, on purpose.** For now, some content is made up so the
   demo looks finished: patient reviews, doctor cards, numbers, and the
   "HIPAA compliant" claim. The user's company is signing the BAAs.
   - All made-up content lives in one file.
   - It shows only when `REACT_APP_DEMO_CONTENT=true`. Without it, the
     page shows only true content, so nothing made up can reach a real
     launch by accident.
   - Before launch: turn the setting off, and replace or delete the
     made-up content. "HIPAA compliant" also needs the risk review,
     policies and staff training, not only BAAs.
4. **Safety.** The 988 crisis line is always on the page, with or without
   demo content. The page never promises a diagnosis or medication.

## B15. Decisions (2026-12-29, landing page redesign)

The first landing page (T31) looked like a template: ten sections of the
same white cards, small text, and no picture of the app. We compared it
with similar services (Brightside, Talkspace, Cerebral, Headspace). They
show prices and screens of their app. We redesign the page (planned as T32).

1. **Fewer, stronger sections.** About six: top part, how it works, a tour
   of the app, pricing, trust and privacy, questions. Each section looks
   different. Doctors and reviews shrink to one small strip.
2. **Screens of the app.** Real screenshots of our own pages (the plan,
   progress, the chat, the check-in), taken with made-up test data only.
   Never real patient data.
3. **Pricing and how fast.** Plans with prices, "insurance accepted", and
   how soon a patient can see a doctor. Prices and access times are made
   up for now, so they are demo content (B14, item 3). Without demo
   content, the page shows only true facts, such as "your doctor reviews
   your plan within 24 hours after the visit".
4. **Kept from B14.** "Get started" and "Join as a doctor" stay the main
   buttons. The 988 crisis line always shows. Made-up content still shows
   only with `REACT_APP_DEMO_CONTENT=true`.
5. **Not now.** A free check-in before sign-up, video visits, and messages
   between visits were discussed and not chosen.

## B16. Decisions (2026-12-29, referral time)

On a referral, the first doctor picked the date and time. But they could
not see the new doctor's calendar. The new doctor could reject the time,
and the referral had to start again. Planned as T33.

1. **The doctor picks who, not when.** The first doctor picks only the
   specialization and the new doctor.
2. **The patient picks when.** The patient picks the date and time when
   they confirm the referral. They see the new doctor's working hours.
   The time must be free for both, as with any booking.
3. **Nothing else changes.** The referral still starts `pending`. The new
   doctor still sees it only after the patient confirms, and still
   accepts or rejects it. A follow-up is still booked by the doctor with
   a date and time.

## B17. Decisions (2026-12-29, a referral that waits too long)

A referral waits for the patient to pick a time (B16). If they never do,
it stays `pending` forever. Nobody notices the patient has dropped out,
and the first doctor cannot book a follow-up. Planned as T34.

1. **Remind the patient.** One in-app reminder a day, from 9:00, for the
   first 7 days. Then no more, so it does not feel like nagging.
2. **Tell the doctor.** After 3 days without a time, the referring doctor
   gets one in-app notification. This is not a safety alert, so the admin
   is not involved.
3. **The doctor can cancel.** While the referral still waits, the
   referring doctor can cancel it. The patient is told. Then the doctor
   can book a follow-up or refer again.
4. **Nothing else changes.** Once the patient picks a time, the referral
   is a normal pending booking (B16).

## B18. Decisions (2026-12-31, sign in with Google or Microsoft)

Typing a new password is one more reason to give up at sign-up. Most
patients already have a Gmail or Outlook account. Planned as T36 and T37.

1. **Two providers.** Google (Gmail) and Microsoft (Outlook, Hotmail and
   work or school accounts). This uses OAuth: the person signs in on
   Google's or Microsoft's own page, and we only get their name and email.
2. **Our own server does it.** Not Supabase login (rule: Supabase is only
   the database). After sign-in the server gives our normal login token,
   so roles, ownership checks and the auto logout (B13) do not change.
3. **Passwords stay.** Email and password login and register work as
   today. An account made with Google or Microsoft has no password.
4. **Only a checked email.** We use the email only when Google or
   Microsoft says they checked it. Otherwise sign-in is refused. This
   stops someone from taking over an account with a fake email.
5. **Who gets in.**
   - A new email: a new patient account. Doctors still apply from inside
     the app, as today.
   - A known email: signs in to that account, patient or doctor. The
     Google or Microsoft account is remembered for next time.
   - The admin: refused. The admin uses the password only, because that
     account controls everything.
6. **Privacy.** Google and Microsoft only learn that the person signed
   in to our app. No health data goes to them. Every sign-in is written
   to the audit log, with the provider. Never a token.
7. **Not now.** Apple sign-in, linking or unlinking accounts from a
   settings page, and setting a password later for an account that has
   none.
