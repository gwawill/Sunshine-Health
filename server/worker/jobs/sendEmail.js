// Sends one email (task T15). The job carries only { userId, template }.
// The address is looked up here, so it never sits in the queue.
// A failed send is retried by the queue (lib/jobRules.js), then kept in
// the failed list. The in-app notification has already been delivered.

export const makeSendEmailJob = ({ db, mailer }) => async ({ userId, template }) => {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!user?.email) return { skipped: true };
  await mailer({ to: user.email, template });
  return { sent: true };
};
