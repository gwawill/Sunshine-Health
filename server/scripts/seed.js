// Starting data for the database (task T08a). Today: the first admin.
// Run from server/ with:  npm run db:seed
// Or set up everything:   npm run db:setup   (migrations, then this)
//
// The details come from server/.env (see lib/seedAdmin.js).
// The password is never printed.

import prisma from "../lib/db.js";
import { hashPassword } from "../lib/password.js";
import { writeAudit } from "../lib/audit.js";
import { planAdminSeed } from "../lib/seedAdmin.js";

const email = (process.env.ADMIN_EMAIL ?? "").trim();
const existing = email
  ? await prisma.user.findUnique({ where: { email }, select: { id: true, isAdmin: true, password: true } })
  : null;

const plan = planAdminSeed(
  process.env,
  existing && { isAdmin: existing.isAdmin, hasPassword: Boolean(existing.password) }
);
let code = 0;

if (plan.action === "create") {
  const user = await prisma.user.create({
    data: {
      name: plan.name,
      email: plan.email,
      password: await hashPassword(process.env.ADMIN_PASSWORD),
      isAdmin: true,
    },
    select: { id: true },
  });
  await writeAudit({ actorRole: "system", action: "user.create_admin", targetType: "User", targetId: user.id });
} else if (plan.action === "promote") {
  const data = plan.setPassword
    ? { isAdmin: true, password: await hashPassword(process.env.ADMIN_PASSWORD) }
    : { isAdmin: true };
  await prisma.user.update({ where: { id: existing.id }, data });
  await writeAudit({ actorRole: "system", action: "user.grant_admin", targetType: "User", targetId: existing.id });
} else if (plan.action === "error") {
  code = 1;
}

console.log(`Seed: ${plan.message}`);
await prisma.$disconnect();
process.exit(code);
