import prisma from "../lib/db.js";

// Checks the logged-in user's role (spec rule A3, design 7.1).
// Use it after authMiddleware, which puts the user id on req.userId.
//
//   router.get("/x", authMiddleware, requireRole("admin"), handler)
//
// Roles:
//   "admin"  - the user has isAdmin
//   "doctor" - the user has isDoctor (set when the admin approves them)
//
// 401 if the user no longer exists. 403 if they lack the role.
// On success, the user is put on req.user.

const ROLE_CHECKS = {
  admin: (user) => user.isAdmin,
  doctor: (user) => user.isDoctor,
};

// Loads only the fields the role check needs.
const loadUser = (id) =>
  prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, isAdmin: true, isDoctor: true },
  });

// Builds the middleware. "findUser" can be swapped for a fake in tests.
export const makeRequireRole =
  (findUser) =>
  (role) => {
    const hasRole = ROLE_CHECKS[role];
    if (!hasRole) {
      // A typo in a route file should fail at start-up, not at request time.
      throw new Error(`Unknown role: ${role}`);
    }

    return async (req, res, next) => {
      try {
        const user = req.userId ? await findUser(req.userId) : null;
        if (!user) {
          return res.status(401).json({
            message: "Auth Failed!",
            success: false,
          });
        }
        if (!hasRole(user)) {
          return res.status(403).json({
            message: "You do not have access to this.",
            success: false,
          });
        }
        req.user = user;
        next();
      } catch (err) {
        return res.status(500).json({
          message: "Internal Server Error!",
          success: false,
          error: err.message,
        });
      }
    };
  };

export const requireRole = makeRequireRole(loadUser);
