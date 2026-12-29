// The whole care journey, in order (task T25, spec story 13):
// booking with the questions -> doctor accepts -> chat -> finish ->
// AI summary (fake AI) -> doctor review -> patient sees the plan ->
// weekly check-in with high risk -> doctor acknowledges the alert ->
// hand-off to a second doctor (T28: who sees the patient's data).
//
// The steps share one set of test users, so they run in this order.

const pad = (n) => String(n).padStart(2, "0");
const tomorrow = () => {
  const d = new Date(Date.now() + 86400000);
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
};

describe("Care journey", { testIsolation: false }, () => {
  let seed;
  let bookingId;
  let analysisId;

  before(() => {
    cy.task("seed").then((s) => (seed = s));
  });

  after(() => {
    cy.task("chat:close", "patient");
    cy.task("chat:close", "patient2");
    cy.task("chat:close", "doctorB");
  });

  it("patient answers the questions and books a visit", () => {
    const { patient } = seed.users;
    cy.visitAs(patient, `/doctor/book-appointment/${seed.doctorId}`);
    cy.contains("h3", `Dr. ${seed.doctorName}`);
    cy.contains("Two short questionnaires");

    // Booking is only possible after the questions.
    cy.contains("button", "Save my answers").should("be.disabled");
    // "1: Several days" everywhere, but 0 for question 9 (self-harm).
    cy.get('[role="radiogroup"]').should("have.length", 16).each((group) => {
      cy.wrap(group).find('[aria-label^="1:"]').click();
    });
    cy.get('[aria-labelledby="phq9-q8"] [aria-label^="0:"]').click();
    cy.contains("16 of 16 answered");
    cy.contains("button", "Save my answers").click();

    // The server scored it: PHQ-9 8 (mild), GAD-7 7 (mild). Not high risk.
    cy.contains("Your answers are ready");
    cy.contains("PHQ-9 8");
    cy.contains("GAD-7 7");
    cy.contains("988").should("not.exist");

    cy.get("#booking-date").click().type(`${tomorrow()}{enter}`);
    cy.pickTime("#booking-time", "10:00");
    cy.contains("button", "Check availability").click();
    cy.contains("This time is free.");
    cy.contains("button", "Book appointment").click();
    cy.location("pathname").should("eq", "/");

    cy.visitAs(patient, "/appointments");
    cy.contains("tr", seed.doctorName).should("contain", "Pending");
  });

  it("doctor sees the scores and accepts the booking", () => {
    const { doctor, patient } = seed.users;
    cy.api("GET", "/doctor/doctor-appointments", null, doctor).then((r) => {
      expect(r.body.data).to.have.length(1);
      bookingId = r.body.data[0]._id;
    });
    cy.visitAs(doctor, "/doctor/appointments");
    cy.contains("tr", patient.name).as("row");
    cy.get("@row").should("contain", "PHQ-9").and("contain", "8");
    cy.get("@row").contains("button", "Accept").click();
    cy.get("@row").should("contain", "Approved");
    cy.get("@row").contains("Open chat");
  });

  it("chat: both people talk, then the doctor finishes", () => {
    const { doctor, patient } = seed.users;
    cy.task("db:startBookingNow", bookingId);

    cy.visitAs(doctor, `/chat/${bookingId}`);
    cy.contains("Waiting for the patient to join");
    cy.get('textarea[aria-label="Message"]').should("be.disabled");

    // The patient joins from a second connection.
    cy.task("chat:join", { name: "patient", token: patient.token, bookingId }).should("eq", "patient");
    cy.contains("The patient is here");

    cy.task("chat:send", { name: "patient", bookingId, text: "I slept badly this week." });
    cy.contains(".sh-msg.sh-them", "I slept badly this week.");

    cy.get('textarea[aria-label="Message"]').type("Thanks for telling me. Let's talk about sleep.{enter}");
    cy.contains(".sh-msg.sh-me", "Thanks for telling me.");
    cy.task("chat:received", "patient").should("include", "Thanks for telling me. Let's talk about sleep.");

    cy.contains("button", "Finish").click();
    cy.confirmPopup("Finish");
    cy.contains("The doctor ended the chat.");
    cy.get('textarea[aria-label="Message"]').should("not.exist");
  });

  it("the AI summary is made in the background", () => {
    const { doctor } = seed.users;
    cy.task("waitForAnalysis", { token: doctor.token, bookingId }).then((id) => (analysisId = id));
    cy.api("GET", "/auth/user-appointments", null, seed.users.patient).its("body.data.0.status").should("eq", "completed");
  });

  it("doctor reviews and approves the plan", () => {
    const { doctor, patient } = seed.users;
    cy.visitAs(doctor, "/doctor/reviews");
    cy.contains("tr", patient.name).contains("button", "Review").click();
    cy.location("pathname").should("eq", `/doctor/reviews/${analysisId}`);

    // The fake AI's draft (see e2e/fake-llm.mjs).
    cy.get("#summary").should("contain.value", "poor sleep and stress at work");
    cy.contains("AI risk level");
    cy.contains("Low");
    cy.contains("Work stress");

    cy.contains("button", "Right").click();

    // The AI left a "[PHONE]" blank: approving is blocked until it is fixed.
    cy.contains("Please replace [PHONE] with real text.");
    cy.contains("button", "Approve and send to the patient").should("be.disabled");
    cy.get("#patientTasks")
      .clear()
      .type("Walk for 20 minutes{enter}Bed by 22:30{enter}If you feel unsafe, call or text 988 right away.");
    cy.contains("Please replace [PHONE]").should("not.exist");

    cy.contains("button", "Approve and send to the patient").click();
    cy.confirmPopup("Approve");
    cy.contains("Approved summary and plan");
  });

  it("patient sees the approved plan and ticks a task", () => {
    const { patient } = seed.users;
    cy.visitAs(patient, "/my-plan");
    cy.contains("My care plan");
    cy.contains("Sleep 7 hours most nights");
    cy.contains("Not sleeping at all for two nights");
    cy.contains("If you feel unsafe, call or text 988 right away.");
    cy.contains("[PHONE]").should("not.exist");
    cy.get('[aria-label="Done today: Walk for 20 minutes"]').should("have.attr", "aria-pressed", "false").click();
    cy.get('[aria-label="Done today: Walk for 20 minutes"]').should("have.attr", "aria-pressed", "true");
  });

  it("a very low mood check-in shows the crisis line and alerts the doctor", () => {
    const { patient, doctor } = seed.users;
    cy.visitAs(patient, "/my-plan");
    cy.contains("Weekly check-in");
    cy.contains("button", "Very low").click();
    cy.get('[aria-label="Self-harm question"]').contains("button", "Not at all").click();
    cy.contains("button", "Send check-in").click();
    cy.contains("Your doctor has been asked to check on you.");
    cy.contains("a", "988");

    cy.visitAs(doctor, "/alerts");
    cy.contains("tr", patient.name).as("alert");
    cy.get("@alert").contains("button", "Acknowledge").click();
    cy.confirmPopup("Yes, acknowledge");
    cy.get("@alert").contains("button", "Acknowledge").should("not.exist");
    cy.api("GET", "/alerts", null, doctor).then((r) => {
      expect(r.body.data).to.have.length(1);
      expect(r.body.data[0].status).to.eq("acknowledged");
    });
  });

  it("hand-off: after the new doctor's plan, the first doctor sees data only up to then", () => {
    const { doctor, patient } = seed.users;
    const ymd = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
    let doctorB;
    let newBookingId;

    // A second approved doctor (from a second seed).
    cy.task("seed").then((s2) => (doctorB = { ...s2.users.doctor, doctorId: s2.doctorId }));

    // Doctor A refers the patient to doctor B; the patient picks the time
    // and confirms (spec B16); B accepts.
    cy.then(() =>
      cy.api("POST", `/care/bookings/${bookingId}/referral`, { doctorId: doctorB.doctorId }, doctor)
    ).then((r) => {
      expect(r.status).to.eq(201);
      newBookingId = r.body.data.id;
      cy.api("POST", `/care/referrals/${newBookingId}/confirm`, { date: tomorrow(), time: "11:00" }, patient).its("status").should("eq", 200);
      cy.api("POST", "/doctor/updateAppointmentStatus", { appointmentsId: newBookingId, status: "approved" }, doctorB).its("status").should("eq", 200);
    });

    // During the hand-off, doctor A still sees everything (no cut-off date).
    cy.api("GET", `/care/patients/${seed.patientId}/progress`, null, doctor).then((r) => {
      expect(r.status, JSON.stringify(r.body)).to.eq(200);
      expect(r.body.data.shownUntil).to.eq(null);
    });

    // Doctor B's visit: chat, finish, AI summary, approve plan version 2.
    cy.then(() => {
      cy.task("db:startBookingNow", newBookingId);
      cy.task("chat:join", { name: "doctorB", token: doctorB.token, bookingId: newBookingId });
      cy.task("chat:join", { name: "patient2", token: patient.token, bookingId: newBookingId });
      cy.task("chat:send", { name: "patient2", bookingId: newBookingId, text: "Sleep is a bit better now." });
      cy.task("chat:finish", { name: "doctorB", bookingId: newBookingId });
      cy.task("waitForAnalysis", { token: doctorB.token, bookingId: newBookingId }).then((idB) =>
        cy
          .api(
            "POST",
            `/care/analyses/${idB}/review`,
            {
              summary: "Sleep is improving.",
              plan: { goals: ["Keep sleeping well"], patientTasks: ["Walk daily"], careSteps: ["Check sleep"], warningSigns: ["No sleep"] },
              nextAppointmentDate: ymd(14),
              riskMark: "right",
            },
            doctorB
          )
          .its("status")
          .should("eq", 201)
      );
    });

    // Doctor B sees the new plan. Doctor A's view now stops at B's plan.
    cy.then(() => cy.api("GET", `/care/patients/${seed.patientId}/progress`, null, doctorB)).its("body.data.plan.version").should("eq", 2);
    cy.api("GET", `/care/patients/${seed.patientId}/progress`, null, doctor).then((r) => {
      expect(r.status, JSON.stringify(r.body)).to.eq(200);
      expect(r.body.data.shownUntil).to.be.a("string");
      expect(r.body.data.plan.version).to.eq(1, "A sees the plan from their time, not B's");
      expect(r.body.data.checkIns, "the check-in from A's time is kept").to.have.length(1);
    });
    cy.api("GET", `/care/bookings/${bookingId}/plan`, null, doctor).then((r) => {
      expect(r.body.data.access).to.eq("former");
      expect(r.body.data.plan.version).to.eq(1);
    });

    // A's own records stay: their chat and their review.
    cy.api("GET", `/care/chat/${bookingId}/messages`, null, doctor).its("status").should("eq", 200);
    cy.api("GET", `/care/analyses/${analysisId}`, null, doctor).its("status").should("eq", 200);

    // The page says where the view stops.
    cy.visitAs(doctor, `/doctor/patients/${seed.patientId}`);
    cy.contains("when the patient moved to another doctor.");
  });

  it("the admin sees who opened the patient's data (T29)", () => {
    const { doctor, patient, admin } = seed.users;
    // Doctor A opens the booking's scores; the patient opens their own chat.
    cy.api("GET", `/care/bookings/${bookingId}/assessment`, null, doctor).its("status").should("eq", 200);
    cy.api("GET", `/care/chat/${bookingId}/messages`, null, patient).its("status").should("eq", 200);

    cy.api("GET", `/admin/safety/audit?patientId=${seed.patientId}`, null, admin).then((r) => {
      expect(r.status, JSON.stringify(r.body)).to.eq(200);
      const lines = r.body.data;
      // Every line is about this patient, and none is the patient's own view.
      lines.forEach((l) => {
        expect(l.targetId).to.eq(seed.patientId);
        expect(l.actorRole).not.to.eq("patient");
      });
      // Doctor A opened all five kinds in this journey.
      const byA = new Set(lines.filter((l) => l.actorName === doctor.name).map((l) => l.action));
      ["progress", "scores", "plan", "chat", "summary"].forEach((kind) => expect(byA).to.include(`patient_data.view_${kind}`));
    });

    // The admin page: pick the patient, read the lines.
    cy.visitAs(admin, "/admin/safety");
    cy.contains(".ant-tabs-tab", "Audit log").click();
    cy.get('input[aria-label="Filter by patient"]').click({ force: true }).type(patient.email, { force: true });
    cy.get(".ant-select-dropdown:visible").contains(".ant-select-item-option", patient.email).click();
    cy.contains(`Opened the progress page of ${patient.name}`);
  });
});
