// The public landing page (task T31, spec B14).
// The test build has REACT_APP_DEMO_CONTENT=false: no made-up content.
describe("Landing page", () => {
  let seed;

  before(() => {
    cy.task("seed").then((s) => (seed = s));
  });

  it("a visitor sees the landing page, with the 988 line and no demo content", () => {
    cy.visit("/");
    cy.location("pathname").should("eq", "/");
    cy.contains("h1", "one small step");
    cy.contains("From first check-in to a plan, in four steps");
    cy.contains("Call or text").should("contain", "988");
    // Made-up content shows only in demo builds.
    cy.contains("HIPAA compliant").should("not.exist");
    cy.contains("What patients say").should("not.exist");
    cy.contains("Licensed doctors who listen").should("not.exist");
    // The questions open.
    cy.contains(".ant-collapse-header", "What does the AI do?").click();
    cy.contains("You only see the approved plan.");
  });

  it("Get started leads to register, Log in to login", () => {
    cy.visit("/");
    cy.get(".sh-land-hero").contains("button", "Get started").click();
    cy.location("pathname").should("eq", "/register");
    cy.visit("/");
    cy.get(".sh-land-nav").contains("Log in").click();
    cy.location("pathname").should("eq", "/login");
    // The logo leads back.
    cy.get('a[aria-label="Sunshine Health home"]').click();
    cy.location("pathname").should("eq", "/");
  });

  it("Join as a doctor leads to Apply Doctor after login", () => {
    const { patient } = seed.users;
    cy.visit("/");
    cy.get(".sh-land-hero").contains("button", "Join as a doctor").click();
    cy.location("pathname").should("eq", "/register");
    cy.contains("a", "Log in").click();
    cy.get("#login-form_email").type(patient.email);
    cy.get("#login-form_password").type(patient.password);
    cy.contains("button", "Log in").click();
    cy.location("pathname").should("eq", "/apply-doctor");
  });

  it("a logged-in user still sees their home page", () => {
    cy.visitAs(seed.users.patient, "/");
    cy.get(".sh-side-menu").should("exist");
    cy.get(".sh-land").should("not.exist");
  });
});
