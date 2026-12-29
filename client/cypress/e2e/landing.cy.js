// The public landing page (task T31, spec B14).
// The test build has REACT_APP_DEMO_CONTENT=false: no made-up content.
// Redesigned in T32 (spec B15): app tour, pricing only in demo builds.
describe("Landing page", () => {
  let seed;

  before(() => {
    cy.task("seed").then((s) => (seed = s));
  });

  it("a visitor sees the landing page, with the 988 line and no demo content", () => {
    cy.visit("/");
    cy.location("pathname").should("eq", "/");
    cy.contains("h1", "Care that fits your life");
    cy.contains("From first check-in to a plan, in four steps");
    cy.contains("Call or text").should("contain", "988");
    // The app tour shows real screens of the app (T32). They fade in when
    // scrolled into view, so scroll there first.
    cy.get('#tour img[alt^="The appointment chat"]').scrollIntoView().should("be.visible");
    cy.get('#tour img[alt^="A doctor checking"]').should("exist");
    cy.get('#tour img[alt*="care plan with daily tasks"]').should("exist");
    // Without demo content: true facts in place of prices.
    cy.contains("h2", "Clear times, from booking to plan");
    // Made-up content shows only in demo builds.
    cy.contains("HIPAA compliant").should("not.exist");
    cy.contains("Simple prices").should("not.exist");
    cy.contains("$129").should("not.exist");
    cy.contains("Most popular").should("not.exist");
    cy.get('[aria-label="What patients say"]').should("not.exist");
    // The questions open.
    cy.contains(".ant-collapse-header", "What does the AI do?").click();
    cy.contains("You only see the approved plan.");
  });

  it("the top bar links scroll to their sections", () => {
    cy.visit("/");
    cy.window().its("scrollY").should("eq", 0);
    cy.get(".sh-land-nav").contains("a", "Privacy").click();
    cy.location("pathname").should("eq", "/");
    cy.window().its("scrollY").should("be.gt", 500);
    // The section ends up just under the fixed top bar. "should" measures
    // again until the smooth scroll is over.
    cy.get("#privacy").should(($s) => {
      expect(Math.abs($s[0].getBoundingClientRect().top - 72)).to.be.lt(20);
    });
    cy.get(".sh-land-nav").should("have.class", "sh-on");
    // The logo goes back to the top.
    cy.get('a[aria-label="Sunshine Health home"]').click();
    cy.window().its("scrollY").should("be.lt", 5);
  });

  it("on a phone, the menu button opens the links and a link scrolls to its section", () => {
    cy.viewport(390, 844);
    cy.visit("/");
    cy.get(".sh-land-links").should("not.be.visible");
    cy.get("#sh-land-menu").should("not.exist");
    cy.get('button[aria-label="Open menu"]').should("have.attr", "aria-expanded", "false").click();
    cy.get("#sh-land-menu").should("be.visible").contains("a", "FAQ").click();
    cy.get("#sh-land-menu").should("not.exist");
    cy.get("#faq").should(($s) => {
      expect(Math.abs($s[0].getBoundingClientRect().top - 72)).to.be.lt(20);
    });
    // Escape closes it, and the menu holds Log in.
    cy.get('button[aria-label="Open menu"]').click();
    cy.get("body").type("{esc}");
    cy.get("#sh-land-menu").should("not.exist");
    cy.get('button[aria-label="Open menu"]').click();
    cy.get("#sh-land-menu").contains("Log in").click();
    cy.location("pathname").should("eq", "/login");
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

  it("logging in from the landing page leads to the home page", () => {
    const { patient } = seed.users;
    cy.visit("/");
    cy.get(".sh-land-nav").contains("Log in").click();
    cy.get("#login-form_email").type(patient.email);
    cy.get("#login-form_password").type(patient.password);
    cy.contains("button", "Log in").click();
    cy.location("pathname").should("eq", "/");
    cy.get(".sh-side-menu").should("exist");
    cy.get(".sh-land").should("not.exist");
  });

  it("logging out leads back to the landing page", () => {
    cy.visitAs(seed.users.patient, "/appointments");
    cy.contains("Logout").click();
    cy.location("pathname").should("eq", "/");
    cy.get(".sh-land").should("exist");
    cy.window().its("localStorage.token").should("not.exist");
  });
});
