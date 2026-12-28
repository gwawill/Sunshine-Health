// Login and role checks (task T25, spec rule A8).
describe("Login and roles", () => {
  let seed;

  before(() => {
    cy.task("seed").then((s) => (seed = s));
  });

  it("a page that needs login sends you to the login form", () => {
    cy.visit("/appointments");
    cy.location("pathname").should("eq", "/login");
  });

  it("a wrong password is refused, the right one logs in", () => {
    const { patient } = seed.users;
    cy.visit("/login");
    cy.get("#login-form_email").type(patient.email);
    cy.get("#login-form_password").type("wrong-password1");
    cy.contains("button", "Log in").click();
    cy.location("pathname").should("eq", "/login");

    cy.get("#login-form_password").clear().type(patient.password);
    cy.contains("button", "Log in").click();
    cy.location("pathname").should("eq", "/");
    cy.window().its("localStorage.token").should("be.a", "string");
  });

  it("each role sees only its own menu", () => {
    const { patient, doctor, admin } = seed.users;
    const menu = ".sh-side-menu";
    cy.visitAs(patient, "/");
    cy.get(menu).should("contain", "My Plan").and("not.contain", "Reviews").and("not.contain", "Safety");
    cy.visitAs(doctor, "/");
    cy.get(menu).should("contain", "Reviews").and("not.contain", "My Plan").and("not.contain", "Safety");
    cy.visitAs(admin, "/");
    cy.get(menu).should("contain", "Safety").and("not.contain", "Reviews").and("not.contain", "My Plan");
  });

  it("the server refuses the wrong role, even without the menu", () => {
    const { patient, doctor } = seed.users;
    cy.api("GET", "/admin/getAllUser", null, patient).its("status").should("eq", 403);
    cy.api("GET", "/admin/getAllUser", null, doctor).its("status").should("eq", 403);
    cy.api("GET", "/admin/safety/audit", null, doctor).its("status").should("eq", 403);
    cy.api("GET", "/care/analyses", null, patient).its("status").should("eq", 403);
    cy.api("GET", "/care/analyses").its("status").should("eq", 401);
  });

  it("a patient opening an admin page sees no admin data", () => {
    const { patient } = seed.users;
    cy.visitAs(patient, "/admin/users");
    cy.contains(seed.users.admin.email).should("not.exist");
    cy.contains(seed.users.doctor.email).should("not.exist");
  });
});
