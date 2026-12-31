import { startUrl, oauthFailMessage, readOAuthFailure, PROVIDER_LABELS } from "./oauth";

test("a button links to the server's start route", () => {
  expect(startUrl("google", "http://localhost:8080/api/v1")).toBe("http://localhost:8080/api/v1/auth/oauth/google/start");
  expect(startUrl("microsoft", "https://api.example.com/api/v1/")).toBe("https://api.example.com/api/v1/auth/oauth/microsoft/start");
});

test("each reason has its own plain message, and anything else is a general one", () => {
  expect(oauthFailMessage("cancelled")).toMatch(/cancelled/);
  expect(oauthFailMessage("email-not-checked")).toMatch(/not confirmed/);
  expect(oauthFailMessage("admin")).toMatch(/password only/);
  expect(oauthFailMessage("<script>")).toBe(oauthFailMessage("error"));
});

test("the login page reads a failure only from oauth=failed", () => {
  expect(readOAuthFailure("?oauth=failed&reason=admin")).toBe(oauthFailMessage("admin"));
  expect(readOAuthFailure("?oauth=failed")).toBe(oauthFailMessage("error"));
  expect(readOAuthFailure("")).toBeNull();
  expect(readOAuthFailure("?reason=admin")).toBeNull();
});

test("there is a label for both providers", () => {
  expect(Object.keys(PROVIDER_LABELS)).toEqual(["google", "microsoft"]);
});
