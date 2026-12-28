// Answering the questions again within the 14 days (booking page).
describe("Answer the questions again", () => {
  let seed;
  let firstId;

  before(() => {
    cy.task("seed").then((s) => {
      seed = s;
      // Calm answers that are still valid (they count for 14 days).
      cy.api("POST", "/care/assessments", { phq9: [1, 1, 0, 0, 0, 0, 0, 0, 0], gad7: [1, 0, 0, 0, 0, 0, 0] }, s.users.patient).then((r) => {
        expect(r.status).to.eq(201);
        firstId = r.body.data.id;
      });
    });
  });

  it("the patient can answer again, and the new answers are used", () => {
    const { patient } = seed.users;
    cy.visitAs(patient, `/doctor/book-appointment/${seed.doctorId}`);
    cy.contains("Your answers are ready");
    cy.contains("PHQ-9 2");

    // Change of mind: keep the old answers.
    cy.contains("button", "Answer again").click();
    cy.contains("Two short questionnaires");
    cy.contains("button", "Keep my answers from").click();
    cy.contains("Your answers are ready");
    cy.contains("PHQ-9 2");

    // Answer again for real: 2 everywhere, so question 9 is above 0 (high risk).
    cy.contains("button", "Answer again").click();
    cy.get('[role="radiogroup"]').each((group) => {
      cy.wrap(group).find('[aria-label^="2:"]').click();
    });
    cy.contains("button", "Save my answers").click();
    cy.contains("Your answers are ready");
    cy.contains("PHQ-9 18");
    cy.contains("GAD-7 14");
    cy.contains("a", "988");

    cy.api("GET", "/care/assessments/current", null, patient).then((r) => {
      expect(r.body.data.id).not.to.eq(firstId);
      expect(r.body.data.phq9Total).to.eq(18);
    });
  });
});
