// Sends email (task T15). Emails NEVER hold patient details (FR-019):
// no names, no scores, no chat text. They only say "please log in".
//
// Settings in server/.env (for testing, a test inbox such as Mailtrap):
//   SMTP_HOST, SMTP_PORT (default 587), SMTP_USER, SMTP_PASS, MAIL_FROM
//   SMTP_SECURE=true for port 465.

import nodemailer from "nodemailer";

export const mailConfig = (env = process.env) => ({
  host: env.SMTP_HOST || "",
  port: Number(env.SMTP_PORT || 587),
  secure: env.SMTP_SECURE === "true",
  user: env.SMTP_USER || "",
  pass: env.SMTP_PASS || "",
  from: env.MAIL_FROM || "Sunshine Health <no-reply@sunshine-health.local>",
});

export const mailReady = (config) => Boolean(config.host);

// Fixed texts. Nothing about the patient is ever added to them.
export const TEMPLATES = Object.freeze({
  alert: {
    subject: "Sunshine Health: you have a new alert",
    text:
      "Hello,\n\n" +
      "You have a new alert in Sunshine Health. Please log in to see it.\n\n" +
      "This email has no patient details on purpose.\n",
  },
});

// Builds the email for a template. Throws on an unknown template.
export const renderEmail = (template) => {
  const t = TEMPLATES[template];
  if (!t) throw new Error(`Unknown email template "${template}".`);
  return { subject: t.subject, text: t.text };
};

// The sender. "createTransport" can be swapped for a fake in tests.
export const makeMailer = (config, createTransport = nodemailer.createTransport) => {
  let transport = null;
  return async ({ to, template }) => {
    if (!mailReady(config)) throw new Error("Email is not set up (SMTP_HOST is missing).");
    transport ??= createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.user ? { user: config.user, pass: config.pass } : undefined,
    });
    const { subject, text } = renderEmail(template);
    await transport.sendMail({ from: config.from, to, subject, text });
  };
};
