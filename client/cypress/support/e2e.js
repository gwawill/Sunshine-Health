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

// Picks a time ("HH:mm") in one of our time boxes (components/theme/Pickers.jsx)
// by clicking: the hour, then the minutes (a multiple of 5).
Cypress.Commands.add("pickTime", (selector, time) => {
  cy.get(selector).click();
  cy.get(".sh-time-pop:visible").within(() => {
    cy.get(".sh-time-hours").contains("button", time.slice(0, 2)).click();
    cy.get(".sh-time-minutes").contains("button", `:${time.slice(3)}`).click();
  });
  cy.get(selector).should("have.value", time);
});
