import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { users } from "../db.js";
import { publicUser, requireAuth, signToken } from "../middleware.js";
import { httpError, isValidDate } from "../slots.js";

/* ************************************************************************
    Registration and login routes for all users (patients, staff, admins)      
   ************************************************************************ */

const router = Router();

// Signup is open to patients and practitioner applicants; administrators remain provisioned separately.
const email = z.string().trim().toLowerCase().email("Enter a valid email address");
const staffRoleSchema = z.enum(["doctor", "nurse"]);
const passwordResetRequestMessage =
  "Your password reset request was successfully sent to an administrator.";

const signupSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required"),
  lastName: z.string().trim().min(1, "Last name is required"),
  emailAddress: email,
  phoneNumber: z.string().trim().min(7, "Enter a valid phone number"),
  gender: z.string().trim().max(80).optional(),
  address: z.string().trim().min(1, "Address is required").max(300),
  password: z.string().min(8, "Password must be at least 8 characters"),
  accountType: z.enum(["patient", "practitioner"]).default("patient"),
  staffRole: staffRoleSchema.optional(),
  dateOfBirth: z.string().refine(
    (d) => isValidDate(d) && new Date(d) < new Date(),
    "Date of birth must be a past date in YYYY-MM-DD format",
  ),
}).superRefine((body, ctx) => {
  if (body.accountType === "practitioner" && !body.staffRole) {
    ctx.addIssue({ code: "custom", path: ["staffRole"], message: "Choose doctor or nurse" });
  }
  if (body.accountType === "patient" && body.staffRole) {
    ctx.addIssue({ code: "custom", path: ["staffRole"], message: "Only practitioner applications can include a staff role" });
  }
});

router.post("/signup", async (req, res, next) => {
  try {
    const body = signupSchema.parse(req.body);

    const now = new Date();
    const doc = {
      firstName: body.firstName,
      lastName: body.lastName,
      emailAddress: body.emailAddress,
      phoneNumber: body.phoneNumber,
      ...(body.gender ? { gender: body.gender } : {}),
      address: body.address,
      passwordHash: await bcrypt.hash(body.password, 12),
      dateOfBirth: new Date(`${body.dateOfBirth}T00:00:00Z`),
      role: body.accountType === "practitioner" ? "pending_practitioner" : "patient",
      ...(body.accountType === "practitioner"
        ? { requestedStaffRole: body.staffRole, applicationStatus: "pending" }
        : {}),
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    // Insert the new user into the database. If the email is already taken, MongoDB will throw a duplicate key error (code 11000).
    try {
      const { insertedId } = await users().insertOne(doc);
      doc._id = insertedId;
    } catch (err) {
      if (err.code === 11000) throw httpError(409, "An account with that email already exists");
      throw err;
    }

    res.status(201).json({ token: signToken(doc), user: publicUser(doc) });
  } catch (err) {
    next(err);
  }
});

// patientLogin() / staffLogin(): one login for every role
router.post("/login", async (req, res, next) => {
  try {
    const { emailAddress, password } = z
      .object({ emailAddress: email, password: z.string().min(1, "Password is required") })
      .parse(req.body);

    const user = await users().findOne({ emailAddress });
    // Same message for unknown email and wrong password so accounts can't be enumerated.
    const ok = user && user.isActive !== false && (await bcrypt.compare(password, user.passwordHash));
    if (!ok) throw httpError(401, "Incorrect email or password");

    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

router.post("/password-reset-requests", async (req, res, next) => {
  try {
    const { emailAddress } = z.object({ emailAddress: email }).parse(req.body);
    const now = new Date();
    const user = await users().findOne(
      { emailAddress, role: { $in: ["patient", "staff", "admin"] }, isActive: { $ne: false } },
      { projection: { _id: 1 } },
    );

    if (!user) throw httpError(404, "No active CliniX account was found for this email address.");

    const updated = await users().updateOne(
      {
        _id: user._id,
        role: { $in: ["patient", "staff", "admin"] },
        isActive: { $ne: false },
        $or: [
          { passwordResetRequestedAt: { $exists: false } },
          { passwordResetRequestedAt: { $lt: new Date(now.getTime() - 60_000) } },
        ],
      },
      {
        $set: { passwordResetRequestStatus: "requested", passwordResetRequestedAt: now, updatedAt: now },
        $unset: { passwordResetTempHash: "", passwordResetExpiresAt: "" },
      },
    );
    if (!updated.matchedCount) {
      const activeUser = await users().findOne(
        { _id: user._id, role: { $in: ["patient", "staff", "admin"] }, isActive: { $ne: false } },
        { projection: { _id: 1 } },
      );
      if (!activeUser) throw httpError(404, "No active CliniX account was found for this email address.");
    }

    res.json({ message: passwordResetRequestMessage });
  } catch (err) {
    next(err);
  }
});

router.post("/password-reset", async (req, res, next) => {
  try {
    const body = z.object({
      emailAddress: email,
      temporaryPassword: z.string().length(8),
      newPassword: z.string().min(8, "Password must be at least 8 characters"),
      confirmPassword: z.string(),
    }).superRefine((value, ctx) => {
      if (value.newPassword !== value.confirmPassword) {
        ctx.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match" });
      }
    }).parse(req.body);

    const now = new Date();
    const user = await users().findOne({
      emailAddress: body.emailAddress,
      role: { $in: ["patient", "staff", "admin"] },
      isActive: { $ne: false },
      passwordResetRequestStatus: "issued",
      passwordResetExpiresAt: { $gt: now },
    });
    const invalidMessage = "The email or temporary password is invalid or expired";
    if (
      !user ||
      typeof user.passwordResetTempHash !== "string" ||
      !(await bcrypt.compare(body.temporaryPassword, user.passwordResetTempHash))
    ) {
      throw httpError(400, invalidMessage);
    }

    const updated = await users().updateOne(
      {
        _id: user._id,
        passwordResetRequestStatus: "issued",
        passwordResetTempHash: user.passwordResetTempHash,
        passwordResetExpiresAt: { $gt: now },
        isActive: { $ne: false },
      },
      {
        $set: { passwordHash: await bcrypt.hash(body.newPassword, 12), updatedAt: now },
        $unset: {
          passwordResetRequestStatus: "",
          passwordResetRequestedAt: "",
          passwordResetTempHash: "",
          passwordResetExpiresAt: "",
        },
      },
    );
    if (!updated.matchedCount) throw httpError(409, invalidMessage);

    res.json({ message: "Your password has been updated. You can now sign in." });
  } catch (err) {
    next(err);
  }
});

// Returns the currently logged in user. The client can use this to check if a token is still valid.
router.get("/me", requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

export default router;
