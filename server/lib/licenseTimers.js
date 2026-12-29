// License expiry warnings (task T27). Run by the server's timers.
//
// 30 days before a doctor's license expires, the doctor and every admin get
// one notification. If the date is already closer (or past) when we first
// see it, they are told at once. Each expiry date is warned about once:
// "licenseWarnedFor" remembers it, and a new date starts again.
//
// An expired license needs no job: the booking list and booking routes
// check the date themselves (lib/providerCheck.js).

import prisma from "./db.js";
import { NOTIFICATION_PATHS } from "./notificationPaths.js";
import { daysUntilExpiry } from "./providerCheck.js";

export const WARN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const warningText = (days) =>
  days < 0 ? "has expired" : days === 0 ? "expires today" : days === 1 ? "expires tomorrow" : `expires in ${days} days`;

export const makeLicenseWarnings = ({ db }) => async (now = new Date()) => {
  const today = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const doctors = await db.doctor.findMany({
    where: { status: "approved", licenseExpiresAt: { not: null, lte: new Date(today.getTime() + WARN_DAYS * DAY_MS) } },
    select: { id: true, userId: true, firstName: true, lastName: true, licenseExpiresAt: true, licenseWarnedFor: true },
  });
  const due = doctors.filter((d) => !d.licenseWarnedFor || d.licenseWarnedFor.getTime() !== d.licenseExpiresAt.getTime());
  if (due.length === 0) return 0;
  const admins = await db.user.findMany({ where: { isAdmin: true }, select: { id: true } });

  let sent = 0;
  for (const d of due) {
    const days = daysUntilExpiry(d, now);
    const name = `${d.firstName} ${d.lastName}`;
    await db.$transaction(async (tx) => {
      // Claim it first, so two timers never send the same warning twice.
      const claimed = await tx.doctor.updateMany({
        where: { id: d.id, OR: [{ licenseWarnedFor: null }, { licenseWarnedFor: { not: d.licenseExpiresAt } }] },
        data: { licenseWarnedFor: d.licenseExpiresAt },
      });
      if (claimed.count !== 1) return;
      await tx.notification.createMany({
        data: [
          {
            userId: d.userId,
            type: "license-expiring",
            message: `Your license ${warningText(days)}. Please enter your new expiry date in your profile, or patients cannot book you after it expires.`,
            onClickPath: NOTIFICATION_PATHS.NOTIFICATIONS,
          },
          ...admins.map((a) => ({
            userId: a.id,
            type: "license-expiring",
            message: `Dr. ${name}'s license ${warningText(days)}.`,
            data: { doctorId: d.id, name },
            onClickPath: NOTIFICATION_PATHS.ADMIN_DOCTORS,
          })),
        ],
      });
      sent++;
    });
  }
  return sent;
};

export const runLicenseWarnings = makeLicenseWarnings({ db: prisma });
