// Day and week helpers for check-ins and reminders (task T18).
// They use the SERVER's time zone. Patients in other time zones are a known
// limit.

import moment from "moment";

// A calendar day as a DATE value: the day at 00:00 UTC.
// (A DATE column stores only the day, so this keeps days stable.)
const asDateValue = (m) => new Date(`${m.format("YYYY-MM-DD")}T00:00:00Z`);

// Monday of the week that contains "date" (server time), as a DATE value.
export const weekStartOf = (date = new Date()) => asDateValue(moment(date).startOf("isoWeek"));

// The Monday "weeksAgo" weeks before this week's Monday.
export const weekStartBefore = (date, weeksAgo) =>
  asDateValue(moment(date).startOf("isoWeek").subtract(weeksAgo, "weeks"));

// The start of this week (Monday 00:00) in server time, as a moment in time.
// weeksAgo: the same for an earlier week.
export const startOfWeek = (date = new Date(), weeksAgo = 0) =>
  moment(date).startOf("isoWeek").subtract(weeksAgo, "weeks").toDate();

// The start of today in server time, as a normal moment in time.
export const startOfToday = (date = new Date()) => moment(date).startOf("day").toDate();

// Today as "YYYY-MM-DD" (server time).
export const todayString = (date = new Date()) => moment(date).format("YYYY-MM-DD");

// The day of the week (1 = Monday ... 7 = Sunday) and the hour, server time.
export const weekdayAndHour = (date = new Date()) => ({
  weekday: moment(date).isoWeekday(),
  hour: moment(date).hour(),
});
