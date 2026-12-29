// Log out after no activity (spec B13, item 2, task T30).
//
// - Any mouse, keyboard, scroll or touch use counts as activity. So does an
//   open chat (the chat page calls markActivity).
// - After the idle time (15 minutes by default, sent by the server at
//   login) with no activity, the website logs out.
// - A login token works for 30 minutes. While the user is active, the
//   website gets a new one a few minutes before the old one ends.
//
// The time of the last activity is kept in localStorage, so all open tabs
// share it: working in one tab keeps the others logged in too.

const KEYS = { token: "token", idle: "sessionIdleMinutes", last: "lastActivity" };
export const DEFAULT_IDLE_MINUTES = 15;
// Ask for a new token when this little time is left.
export const REFRESH_BEFORE_MS = 5 * 60 * 1000;
// How often the website checks.
export const CHECK_EVERY_MS = 15 * 1000;

// After login (or a new token): remember the token and the idle time.
export const saveSession = ({ token, idleMinutes }) => {
  localStorage.setItem(KEYS.token, token);
  if (Number.isInteger(idleMinutes) && idleMinutes > 0) localStorage.setItem(KEYS.idle, String(idleMinutes));
  markActivity(true);
};

let lastWrite = 0;
// Notes activity. Writes at most every 5 seconds, unless forced.
export const markActivity = (force = false) => {
  const now = Date.now();
  if (!force && now - lastWrite < 5000) return;
  lastWrite = now;
  localStorage.setItem(KEYS.last, String(now));
};

export const idleMs = () => (Number.parseInt(localStorage.getItem(KEYS.idle), 10) || DEFAULT_IDLE_MINUTES) * 60 * 1000;
export const lastActivityAt = () => Number.parseInt(localStorage.getItem(KEYS.last), 10) || Date.now();

// When the token ends (milliseconds), read from the token itself.
export const tokenEndsAt = (token = localStorage.getItem(KEYS.token)) => {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return payload.exp * 1000;
  } catch {
    return null;
  }
};

// What to do now: "logout", "refresh" or "wait".
export const nextStep = (now = Date.now()) => {
  if (now - lastActivityAt() >= idleMs()) return "logout";
  const ends = tokenEndsAt();
  if (ends && ends - now <= REFRESH_BEFORE_MS) return "refresh";
  return "wait";
};

// Other parts of the website (like the axios check for an ended token)
// ask for a log-out with this event. The session guard does it.
export const SESSION_ENDED_EVENT = "session:ended";
export const endSession = (reason) => window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: reason }));

// The message on the login page, by reason.
const LOGOUT_MESSAGES = {
  idle: () => `You were logged out after ${Math.round(idleMs() / 60000)} minutes without activity.`,
  expired: () => "Your session has ended. Please log in again.",
};

// Remembers why the user was logged out, for the login page. Kept in
// sessionStorage (this tab only), because localStorage is cleared at
// log-out and a second redirect to the login page loses router state.
const REASON_KEY = "logoutMessage";
export const rememberLogoutReason = (reason) => {
  const message = (LOGOUT_MESSAGES[reason] ?? LOGOUT_MESSAGES.expired)();
  sessionStorage.setItem(REASON_KEY, message);
};
// Reads the message once, then forgets it.
export const takeLogoutMessage = () => {
  const message = sessionStorage.getItem(REASON_KEY);
  sessionStorage.removeItem(REASON_KEY);
  return message;
};
