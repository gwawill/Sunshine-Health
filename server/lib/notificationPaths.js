// Where a notification takes the user when they click it.
// Every value must be a real page in client/src/App.js.
// test/notificationPaths.test.js checks that, so a typo cannot slip in.

export const NOTIFICATION_PATHS = Object.freeze({
  // Doctor: their appointment list (new booking requests).
  DOCTOR_APPOINTMENTS: "/doctor/appointments",
  // Doctor: chat summaries to review (task T14).
  DOCTOR_REVIEWS: "/doctor/reviews",
  // Patient: their appointment list (accepted / rejected).
  PATIENT_APPOINTMENTS: "/appointments",
  // Admin: the doctor applications list.
  ADMIN_DOCTORS: "/admin/doctors",
  // Anyone: the notifications page.
  NOTIFICATIONS: "/notifications",
});
