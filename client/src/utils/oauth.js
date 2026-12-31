// Sign in with Google or Microsoft (spec B18, task T37).

// The button text, in one place.
// Google allows "Continue with Google". Microsoft's branding guide asks for
// "Sign in with Microsoft".
export const PROVIDER_LABELS = {
  google: "Continue with Google",
  microsoft: "Sign in with Microsoft",
};

// Where a button sends the person: the server's start route.
// A normal link, not an API call, because the browser must leave the site.
export const startUrl = (provider, base = process.env.REACT_APP_BASE_URL || "/api/v1") =>
  `${String(base).replace(/\/+$/, "")}/auth/oauth/${provider}/start`;

// The short message on the login page after a failed sign-in.
// The server only ever sends one of these reasons.
const FAIL_MESSAGES = {
  cancelled: "Sign-in was cancelled. You can try again, or log in with your email.",
  "email-not-checked":
    "We could not use that account, because its email is not confirmed. Please try another account, or log in with your email.",
  admin: "The admin account logs in with a password only.",
  error: "Sign-in did not work. Please try again.",
};

export const oauthFailMessage = (reason) => FAIL_MESSAGES[reason] ?? FAIL_MESSAGES.error;

// Reads ?oauth=failed&reason=... from the login page address.
export const readOAuthFailure = (search) => {
  const params = new URLSearchParams(search);
  return params.get("oauth") === "failed" ? oauthFailMessage(params.get("reason")) : null;
};
