// Real start and end times for a booking (design 5.3).
//
// The old code saves "date" and "time" as two separate text values.
// "time" even carries the wrong day (the day of booking). So we add one
// real start time (startAt) and end time (endAt).
//
// Time zone: like the old code, dates are read in the server's time zone
// (design section 1, item 7). The result is a normal Date, saved as UTC.

import moment from "moment";

// How long an appointment lasts (spec B9 decision 2). Default 60 minutes.
export const appointmentMinutes = (env = process.env) => {
  const value = Number(env.APPOINTMENT_MINUTES ?? 60);
  if (!Number.isInteger(value) || value < 5 || value > 240) {
    throw new Error("APPOINTMENT_MINUTES must be a whole number from 5 to 240.");
  }
  return value;
};

// Thrown for a date or time that cannot be read. Controllers answer 422.
export class InvalidTimeError extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidTimeError";
  }
}

const windowFrom = (start, minutes) => ({
  startAt: start.toDate(),
  endAt: start.clone().add(minutes, "minutes").toDate(),
});

// From the booking form: date "DD-MM-YYYY" and time "HH:mm".
// Strict: "32-01-2027" or "25:00" are refused.
export const windowFromForm = (date, time, minutes = appointmentMinutes()) => {
  const start = moment(`${date} ${time}`, "DD-MM-YYYY HH:mm", true);
  if (!start.isValid()) {
    throw new InvalidTimeError("Please select a valid date and time!");
  }
  return windowFrom(start, minutes);
};

// From what the old code saved: two ISO strings.
// The day comes from "date". The hour and minute come from "time".
export const windowFromStored = (dateIso, timeIso, minutes = appointmentMinutes()) => {
  const day = moment(dateIso, moment.ISO_8601, true);
  const clock = moment(timeIso, moment.ISO_8601, true);
  if (!day.isValid() || !clock.isValid()) {
    throw new InvalidTimeError("Stored date or time cannot be read.");
  }
  const start = day
    .clone()
    .local()
    .set({ hour: clock.local().hour(), minute: clock.local().minute(), second: 0, millisecond: 0 });
  return windowFrom(start, minutes);
};
