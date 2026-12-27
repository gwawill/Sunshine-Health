// One-time fix: fills startAt and endAt on bookings made before T07.
// Safe to run more than once: it only touches bookings without startAt.
//
// Run from server/:   node scripts/backfillStartAt.js
// Add --dry-run to only count, without saving.

import prisma from "../lib/db.js";
import { windowFromStored } from "../lib/appointmentTime.js";

const dryRun = process.argv.includes("--dry-run");

const bookings = await prisma.booking.findMany({
  where: { startAt: null },
  select: { id: true, date: true, time: true },
});

let fixed = 0;
let skipped = 0;
for (const booking of bookings) {
  try {
    const { startAt, endAt } = windowFromStored(booking.date, booking.time);
    if (!dryRun) {
      // Only if still empty, so two runs at once cannot clash.
      await prisma.booking.updateMany({
        where: { id: booking.id, startAt: null },
        data: { startAt, endAt },
      });
    }
    fixed++;
  } catch (err) {
    // Print the id only. Never print patient data.
    console.log(`Skipped booking ${booking.id}: ${err.message}`);
    skipped++;
  }
}

console.log(
  `${dryRun ? "[dry run] " : ""}Bookings without startAt: ${bookings.length}. ` +
    `${dryRun ? "Would fix" : "Fixed"}: ${fixed}. Skipped: ${skipped}.`
);
await prisma.$disconnect();
process.exit(skipped > 0 ? 1 : 0);
