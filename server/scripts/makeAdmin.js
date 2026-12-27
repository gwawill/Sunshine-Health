// Gives an existing account the admin role (task T08a).
// There is no admin sign-up on purpose: only someone with database
// access can make an admin.
//
// Run from server/:
//   node scripts/makeAdmin.js someone@example.com            make admin
//   node scripts/makeAdmin.js someone@example.com --remove   take it away
//
// The person registers normally first. After this runs, they refresh the
// page (or log in again) and see the admin menu.
// Every change is written to the audit log (spec rule A3).

import prisma from "../lib/db.js";
import { writeAudit } from "../lib/audit.js";

const args = process.argv.slice(2);
const remove = args.includes("--remove");
const email = args.find((a) => !a.startsWith("--"));

const finish = async (code, message) => {
  console.log(message);
  await prisma.$disconnect();
  process.exit(code);
};

if (!email) {
  await finish(1, "Usage: node scripts/makeAdmin.js <email> [--remove]");
}

const user = await prisma.user.findUnique({
  where: { email },
  select: { id: true, isAdmin: true },
});
if (!user) {
  await finish(1, `No account with the email ${email}. Register it first.`);
}

const wanted = !remove;
if (user.isAdmin === wanted) {
  await finish(0, `${email} ${wanted ? "is already an admin" : "is not an admin"}. Nothing changed.`);
}

await prisma.user.update({ where: { id: user.id }, data: { isAdmin: wanted } });
await writeAudit({
  actorRole: "system",
  action: wanted ? "user.grant_admin" : "user.remove_admin",
  targetType: "User",
  targetId: user.id,
});

await finish(
  0,
  wanted
    ? `${email} is now an admin. Refresh the page to see the admin menu.`
    : `${email} is no longer an admin.`
);
