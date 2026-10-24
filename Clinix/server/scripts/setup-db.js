import "dotenv/config";
import { MongoClient } from "mongodb";

const client = new MongoClient(process.env.MONGODB_URI);

const usersValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["firstName", "lastName", "emailAddress", "phoneNumber",
      "passwordHash", "dateOfBirth", "role", "createdAt"],
    properties: {
      firstName: { bsonType: "string", minLength: 1 },
      lastName: { bsonType: "string", minLength: 1 },
      emailAddress: { bsonType: "string", pattern: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$" },
      phoneNumber: { bsonType: "string" },
      passwordHash: { bsonType: "string" },
      dateOfBirth: { bsonType: "date" },
      role: { enum: ["patient", "staff", "admin"] },
      staffRole: { enum: ["doctor", "nurse", "pharmacist", "receptionist"] },
      isActive: { bsonType: "bool" },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
  $or: [{ role: { $ne: "staff" } }, { staffRole: { $exists: true } }],
};

const appointmentsValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["patientId", "staffId", "date", "time", "status", "reason", "createdAt"],
    properties: {
      patientId: { bsonType: "objectId" },
      staffId: { bsonType: "objectId" },
      date: { bsonType: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      time: { bsonType: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" },
      status: { enum: ["pending", "approved", "cancelled", "completed", "no_show"] },
      reason: { bsonType: "string" },
      cancelledBy: { bsonType: "objectId" },
      cancelReason: { bsonType: "string" },
      reminderSentAt: { bsonType: "date" },
      history: {
        bsonType: "array",
        items: {
          bsonType: "object",
          properties: {
            date: { bsonType: "string" },
            time: { bsonType: "string" },
            changedBy: { bsonType: "objectId" },
            changedAt: { bsonType: "date" },
          },
        },
      },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
};

// Create the collection with a validator, or update the validator if it already exists.
async function ensureCollection(db, name, validator) {
  const existing = await db.listCollections({ name }).toArray();
  if (existing.length === 0) {
    await db.createCollection(name, { validator });
    console.log(`created collection: ${name}`);
  } else {
    await db.command({ collMod: name, validator });
    console.log(`updated validator: ${name}`);
  }
}

try {
  await client.connect();
  const db = client.db(process.env.DB_NAME || "clinix");

  await ensureCollection(db, "users", usersValidator);
  await db.collection("users").createIndex({ emailAddress: 1 }, { unique: true });
  await db.collection("users").createIndex({ role: 1 });

  await ensureCollection(db, "appointments", appointmentsValidator);
  const appts = db.collection("appointments");
  await appts.createIndex({ patientId: 1, date: 1, time: 1 });
  await appts.createIndex({ staffId: 1, date: 1, time: 1 }, { name: "staff_slot_active_unique",
    unique: true,
    partialFilterExpression: { status: { $in: ["pending", "approved"] } } });
  await appts.createIndex({ status: 1, date: 1 });

  console.log("indexes ready. collections:",
    (await db.listCollections().toArray()).map((c) => c.name).join(", "));
} finally {
  await client.close();
}
