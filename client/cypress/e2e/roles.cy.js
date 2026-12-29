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

  it("logs out after the idle time, and says why (T30)", () => {
    const { doctor } = seed.users;
    cy.visitAs(doctor, "/appointments");
    cy.location("pathname").should("eq", "/appointments");
    // Pretend the last activity was 16 minutes ago. The guard checks every 15 s.
    cy.window().then((win) => win.localStorage.setItem("lastActivity", String(Date.now() - 16 * 60 * 1000)));
    cy.location("pathname", { timeout: 25000 }).should("eq", "/login");
    cy.contains("You were logged out after 15 minutes without activity.");
    cy.window().its("localStorage.token").should("not.exist");
  });

  it("an active user gets a new 30-minute token (T30)", () => {
    const { patient } = seed.users;
    cy.api("POST", "/auth/refresh-token", {}, patient).then((r) => {
      expect(r.status, JSON.stringify(r.body)).to.eq(200);
      expect(r.body.idleMinutes).to.eq(15);
      const { iat, exp } = JSON.parse(atob(r.body.token.split(".")[1]));
      expect(exp - iat).to.eq(30 * 60);
    });
    cy.api("POST", "/auth/refresh-token", {}, { token: "not-a-token" }).its("status").should("eq", 401);
  });
});
