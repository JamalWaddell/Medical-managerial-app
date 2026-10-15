// Usage: npm run set-role -- <email> <patient|staff|admin> [doctor|nurse|pharmacist|receptionist]
import "dotenv/config";
import { MongoClient } from "mongodb";

const [email, role, staffRole] = process.argv.slice(2);
const ROLES = ["patient", "staff", "admin"];
const STAFF_ROLES = ["doctor", "nurse", "pharmacist", "receptionist"];

if (!email || !ROLES.includes(role) || (role === "staff" && !STAFF_ROLES.includes(staffRole))) {
  console.error("Usage: npm run set-role -- <email> <patient|staff|admin> [doctor|nurse|pharmacist|receptionist]");
  console.error("A staffRole is required when the role is staff.");
  process.exit(1);
}

const client = new MongoClient(process.env.MONGODB_URI);
try {
  await client.connect();
  const update = {
    $set: { role, updatedAt: new Date(), ...(role === "staff" && { staffRole }) },
    ...(role !== "staff" && { $unset: { staffRole: "" } }),
  };
  const result = await client
    .db(process.env.DB_NAME || "clinix")
    .collection("users")
    .updateOne({ emailAddress: email.trim().toLowerCase() }, update);

  if (result.matchedCount === 0) {
    console.error(`No user found with email ${email}`);
    process.exitCode = 1;
  } else {
    console.log(`${email} is now ${role}${role === "staff" ? ` (${staffRole})` : ""}.`);
  }
} finally {
  await client.close();
}
