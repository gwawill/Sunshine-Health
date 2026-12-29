// Where a notification takes the user when they click it.
// Every value must be a real page in client/src/App.js.
// test/notificationPaths.test.js checks that, so a typo cannot slip in.

export const NOTIFICATION_PATHS = Object.freeze({
  // Doctor: their appointment list (new booking requests).
  DOCTOR_APPOINTMENTS: "/doctor/appointments",
  // Doctor: chat summaries to review (task T14).
  DOCTOR_REVIEWS: "/doctor/reviews",
  // Doctor or admin: open alerts (task T15).
  ALERTS: "/alerts",
  // Patient: their appointment list (accepted / rejected).
  PATIENT_APPOINTMENTS: "/appointments",
  // Patient: their current care plan (task T17).
  PATIENT_PLAN: "/my-plan",
  // Admin: the doctor applications list.
  ADMIN_DOCTORS: "/admin/doctors",
  // Anyone: the notifications page.
  NOTIFICATIONS: "/notifications",
});

// Doctor: one chat summary's review page, or the list if there is none.
// (The review page is "/doctor/reviews/:analysisId" in client/src/App.js.)
export const reviewPathOf = (analysisId) =>
  analysisId ? `${NOTIFICATION_PATHS.DOCTOR_REVIEWS}/${analysisId}` : NOTIFICATION_PATHS.DOCTOR_REVIEWS;
