-- Fix notification links saved before this step (they led to a 404 page).
-- New notifications use lib/notificationPaths.js.

-- A new booking request, sent to the doctor: their list is /doctor/appointments.
UPDATE "Notification" SET "onClickPath" = '/doctor/appointments'
WHERE "onClickPath" = '/user/appointments';

-- Booking accepted or rejected, sent to the patient: their list is /appointments.
UPDATE "Notification" SET "onClickPath" = '/appointments'
WHERE "onClickPath" = 'doctor-appointments';
