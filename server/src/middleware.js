import jwt from "jsonwebtoken";
import { ObjectId } from "mongodb";
import { config } from "./config.js";
import { users } from "./db.js";
import { httpError } from "./slots.js";

/* ************************************************************************
      Verifies JWT, loads user, and provides roles based access control   
   ************************************************************************/

// Signs a JWT for the given user.
export function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, config.jwtSecret, { expiresIn: "7d" });
}

// Verifies the bearer token and loads the user, so deactivated accounts are locked out immediately.
export async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) throw httpError(401, "Not signed in");

    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      throw httpError(401, "Session expired, please sign in again");
    }
    // Other signed tokens (such as document links) carry an audience and are never sign-ins.
    if (payload.aud || typeof payload.sub !== "string" || !ObjectId.isValid(payload.sub)) {
      throw httpError(401, "Session expired, please sign in again");
    }

    const user = await users().findOne({ _id: new ObjectId(payload.sub) });
    if (!user || user.isActive === false) throw httpError(401, "Account not available");
    const authPath = req.originalUrl.split("?")[0].replace(/\/+$/, "");
    if (
      user.role === "pending_practitioner" &&
      authPath !== "/api/auth/me"
    ) {
      throw httpError(403, "Your practitioner application is awaiting administrator approval");
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

// Middleware to require a specific user role for access to a route.
export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user.role) ? next() : next(httpError(403, "You don't have permission to do that"));

// Helper function to send a JSON response with the given data.
export function errorHandler(err, _req, res, _next) {
  if (err?.name === "ZodError") {
    return res.status(400).json({ error: err.issues.map((i) => i.message).join(". ") });
  }
  if (err?.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
}

// Converts a user document to a public-facing format, omitting sensitive information.
export const publicUser = (u) => ({
  id: u._id.toString(),
  firstName: u.firstName,
  lastName: u.lastName,
  emailAddress: u.emailAddress,
  phoneNumber: u.phoneNumber,
  dateOfBirth: u.dateOfBirth.toISOString().slice(0, 10),
  gender: u.gender,
  address: u.address,
  role: u.role,
  staffRole: u.staffRole,
  requestedStaffRole: u.requestedStaffRole,
  applicationStatus: u.applicationStatus,
  isActive: u.isActive !== false,
});
