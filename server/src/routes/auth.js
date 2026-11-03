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

// Signup and login for patients. Staff/admin accounts are created by a database administrator (see `npm run set-role`).
const email = z.string().trim().toLowerCase().email("Enter a valid email address");

// Signup schema for patients.
const signupSchema = z.object({
  firstName: z.string().trim().min(1, "First name is required"),
  lastName: z.string().trim().min(1, "Last name is required"),
  emailAddress: email,
  phoneNumber: z.string().trim().min(7, "Enter a valid phone number"),
  gender: z.string().trim().max(80).optional(),
  address: z.string().trim().max(300).optional(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  dateOfBirth: z.string().refine(
    (d) => isValidDate(d) && new Date(d) < new Date(),
    "Date of birth must be a past date in YYYY-MM-DD format",
  ),
});

// patientReg(): everyone signs up as a patient. Zod drops unknown fields, so a client can't ask for a role.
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
      ...(body.address ? { address: body.address } : {}),
      passwordHash: await bcrypt.hash(body.password, 12),
      dateOfBirth: new Date(`${body.dateOfBirth}T00:00:00Z`),
      role: "patient",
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

// Returns the currently logged in user. The client can use this to check if a token is still valid.
router.get("/me", requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

export default router;
