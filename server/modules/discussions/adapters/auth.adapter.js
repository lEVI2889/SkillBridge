import { MOCK_USERS } from "../store/jsonStore.js";

/**
 * Reads the "x-dev-user-id" header sent by the frontend Dev Role Switcher.
 * Defaults to Alex Rivera (Student) if no header is passed.
 * When merging with your team, replace this with your team's real JWT auth middleware.
 */
export const attachCurrentUser = (req, res, next) => {
  if (process.env.USE_MOCK_ADAPTERS === "true") {
    const devUserId = req.headers["x-dev-user-id"];
    const matched = MOCK_USERS.find((u) => u._id === devUserId) || MOCK_USERS[0];
    req.user = { ...matched, isInstructor: matched.role === "instructor" };
    return next();
  }

  if (!req.user) {
    return res.status(401).json({ message: "Authentication required" });
  }
  return next();
};