// Shared helpers for the browser tests (task T25).

// Opens a page as a logged-in user, without going through the login form.
// (The login form itself is tested in roles.cy.js.)
Cypress.Commands.add("visitAs", (user, url) => {
  cy.visit(url, {
    onBeforeLoad(win) {
      win.localStorage.setItem("token", user.token);
    },
  });
});

// Calls the API directly. Does not fail on 4xx, so tests can check refusals.
Cypress.Commands.add("api", (method, url, body, user) =>
  cy.request({
    method,
    url: Cypress.expose("apiUrl") + url,
    body,
    headers: user ? { Authorization: `Bearer ${user.token}` } : {},
    failOnStatusCode: false,
  })
);

// Clicks the OK button of an open antd pop-up confirm.
Cypress.Commands.add("confirmPopup", (label) => {
  cy.get(".ant-popover:visible").contains("button", label).click();
});
