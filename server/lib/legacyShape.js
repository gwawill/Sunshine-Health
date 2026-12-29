// The old client pages were written for MongoDB answers.
// They read "_id", a booking's "doctorInfo" and "userInfo",
// and two notification arrays on the user.
// These helpers turn PostgreSQL rows into that old shape,
// so the old pages keep working (spec rule A1, design 5.1).

// Adds "_id" next to "id".
export const withId = (row) => (row ? { ...row, _id: row.id } : row);

// One notification in the old shape.
const oldNotification = (n) => ({
  // The id lets the website mark one notification as read.
  id: n.id,
  type: n.type,
  message: n.message,
  data: n.data ?? undefined,
  onClickPath: n.onClickPath ?? undefined,
});

// A user in the old shape. The password is never sent.
// Notifications are optional. When given, they become the two old arrays,
// oldest first, like before.
export const legacyUser = (user, notifications) => {
  if (!user) return user;
  // eslint-disable-next-line no-unused-vars
  const { password, notifications: _ignored, ...rest } = user;
  const result = withId(rest);

  if (notifications) {
    // Newest first.
    const sorted = [...notifications].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );
    result.unSeenNotifications = sorted.filter((n) => !n.seen).map(oldNotification);
    result.seenNotifications = sorted.filter((n) => n.seen).map(oldNotification);
  }
  return result;
};

// A doctor in the old shape. The NPI check details (T27) are for the admin
// only, so they are left out here. The NPI and license themselves are
// public in the US, and patients may want to see them.
export const legacyDoctor = (doctor) => {
  if (!doctor) return doctor;
  // eslint-disable-next-line no-unused-vars
  const { npiCheck, npiCheckNote, npiCheckedAt, licenseWarnedFor, ...rest } = doctor;
  return withId(rest);
};

// A doctor for the admin: everything, with the NPI check result.
export const adminDoctor = (doctor) => withId(doctor);

// A booking in the old shape, with "doctorInfo" and "userInfo" objects.
// The booking must be loaded with its "doctor" and "user".
export const legacyBooking = (booking) => {
  if (!booking) return booking;
  const { doctor, user, ...rest } = booking;
  return {
    ...withId(rest),
    doctorInfo: legacyDoctor(doctor),
    userInfo: legacyUser(user),
  };
};
