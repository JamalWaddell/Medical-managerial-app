import "dotenv/config";
import { MongoClient } from "mongodb";

/* ***********************************************
    Create Models or updates MongoDB collections       
   *********************************************** */

// Create a new MongoClient instance using the MongoDB URI from the environment variables.
const client = new MongoClient(process.env.MONGODB_URI);

// User Collection Validator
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
      gender: { bsonType: "string", maxLength: 80 },
      address: { bsonType: "string", maxLength: 300 },
      passwordHash: { bsonType: "string" },
      dateOfBirth: { bsonType: "date" },
      role: { enum: ["patient", "staff", "admin", "pending_practitioner"] },
      staffRole: { enum: ["doctor", "nurse"] },
      requestedStaffRole: { enum: ["doctor", "nurse"] },
      applicationStatus: { enum: ["pending", "approved", "denied"] },
      isActive: { bsonType: "bool" },
      passwordResetRequestStatus: { enum: ["requested", "issued"] },
      passwordResetRequestedAt: { bsonType: "date" },
      passwordResetTempHash: { bsonType: "string" },
      passwordResetExpiresAt: { bsonType: "date" },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
  $or: [{ role: { $ne: "staff" } }, { staffRole: { $exists: true } }],
};

// Appointments Collection Validator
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
      chatClosedBy: { bsonType: "array", items: { bsonType: "objectId" } },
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
      statusUpdatedAt: { bsonType: "date" },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
};

// Medical Records Collection Validator
const medicalRecordsValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["patientId", "staffId", "symptoms", "notes", "dateRecorded", "treatment"],
    properties: {
      patientId: { bsonType: "objectId" },
      staffId: { bsonType: "objectId" },
      symptoms: { bsonType: "string" },
      notes: { bsonType: "string" },
      dateRecorded: { bsonType: "date" },
      treatment: { bsonType: "string" },
      appointmentId: { bsonType: "objectId" },
      medications: { bsonType: "array", items: { bsonType: "string", minLength: 1 } },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
};

// Prescriptions Collection Validator
const prescriptionsValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["patientId", "staffId", "prescriptionDate", "pickupStatus", "createdAt"],
    properties: {
      patientId: { bsonType: "objectId" },
      staffId: { bsonType: "objectId" },
      prescriptionDate: { bsonType: "date" },
      pickupStatus: { enum: ["pending", "approved", "picked_up", "cancelled"] },
      refillOf: { bsonType: "objectId" },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
};

// Prescription Details Collection Validator
const prescriptionDetailsValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["prescriptionId", "medicineId", "dosage", "details", "createdAt"],
    properties: {
      prescriptionId: { bsonType: "objectId" },
      medicineId: { bsonType: "objectId" },
      dosage: { bsonType: "string", minLength: 1 },
      details: { bsonType: "string" },
      quantity: { bsonType: ["int", "long"], minimum: 1 },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
};

// Medicines Collection Validator
const medicinesValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["medicineName", "medicineType", "price", "medicineDescription", "quantityInStock", "sideEffects", "createdAt"],
    properties: {
      medicineName: { bsonType: "string", minLength: 1 },
      medicineType: { bsonType: "string", minLength: 1 },
      price: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 },
      medicineDescription: { bsonType: "string" },
      quantityInStock: { bsonType: ["int", "long"], minimum: 0 },
      sideEffects: { bsonType: "string" },
      standardDosage: { bsonType: "string" },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
};

// Refill Requests Collection Validator
const refillRequestsValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["prescriptionId", "patientId", "staffId", "status", "note", "createdAt"],
    properties: {
      prescriptionId: { bsonType: "objectId" },
      patientId: { bsonType: "objectId" },
      staffId: { bsonType: "objectId" },
      status: { enum: ["pending", "approved", "denied", "cancelled"] },
      note: { bsonType: "string" },
      responseNote: { bsonType: "string" },
      newPrescriptionId: { bsonType: "objectId" },
      resolvedAt: { bsonType: "date" },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
};

// Medication Requests Collection Validator (patient asks for a medicine outside a prescription)
const medicationRequestsValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["patientId", "medicineId", "quantity", "status", "note", "createdAt"],
    properties: {
      patientId: { bsonType: "objectId" },
      medicineId: { bsonType: "objectId" },
      quantity: { bsonType: ["int", "long"], minimum: 1 },
      status: { enum: ["pending", "approved", "denied"] },
      note: { bsonType: "string" },
      responseNote: { bsonType: "string" },
      staffId: { bsonType: "objectId" },
      prescriptionId: { bsonType: "objectId" },
      reviewedAt: { bsonType: "date" },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
};

// Contact Collection Validator
const messagesValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["patientId", "staffId", "senderId", "messageContent", "sentDateTime", "messageStatus"],
    properties: {
      patientId: { bsonType: "objectId" },
      staffId: { bsonType: "objectId" },
      appointmentId: { bsonType: "objectId" },
      senderId: { bsonType: "objectId" },
      messageContent: { bsonType: "string", minLength: 1 },
      sentDateTime: { bsonType: "date" },
      messageStatus: { enum: ["unread", "read"] },
      deletedBy: { bsonType: "array", items: { bsonType: "objectId" } },
    },
  },
};

// Payments Collection Validator
const paymentsValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["prescriptionId", "amount", "paymentDate", "paymentStatus", "paymentMethod", "createdAt"],
    properties: {
      prescriptionId: { bsonType: "objectId" },
      amount: { bsonType: ["double", "int", "long", "decimal"], minimum: 0 },
      paymentDate: { bsonType: "date" },
      paymentStatus: { enum: ["pending", "paid", "failed", "refunded"] },
      paymentMethod: { bsonType: "string", minLength: 1 },
      createdAt: { bsonType: "date" },
      updatedAt: { bsonType: "date" },
    },
  },
};

// Medical History Collection Validator (patient-written conditions; documents live in the medicalDocuments GridFS bucket)
const medicalHistoryValidator = {
  $jsonSchema: {
    bsonType: "object",
    required: ["patientId", "condition", "status", "documents", "createdAt"],
    properties: {
      patientId: { bsonType: "objectId" },
      condition: { bsonType: "string", minLength: 1, maxLength: 120 },
      status: { enum: ["current", "past"] },
      since: { bsonType: "string", maxLength: 60 },
      details: { bsonType: "string", maxLength: 2000 },
      documents: {
        bsonType: "array",
        maxItems: 5,
        items: {
          bsonType: "object",
          required: ["_id", "fileId", "format", "bytes", "originalName", "uploadedAt"],
          properties: {
            _id: { bsonType: "objectId" },
            fileId: { bsonType: "objectId" },
            format: { bsonType: "string" },
            bytes: { bsonType: ["int", "long", "double"], minimum: 1, maximum: 10485760 },
            originalName: { bsonType: "string", maxLength: 120 },
            mimeType: { bsonType: "string" },
            uploadedAt: { bsonType: "date" },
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

// Try statements to ensure the collections exist and have the correct validators and indexes.
try {
  await client.connect();
  const db = client.db(process.env.DB_NAME || "clinix");

  await ensureCollection(db, "users", usersValidator);
  await db.collection("users").createIndex({ emailAddress: 1 }, { unique: true });
  await db.collection("users").createIndex({ role: 1 });
  await db.collection("users").createIndex({ passwordResetRequestStatus: 1, passwordResetRequestedAt: 1 });

  await ensureCollection(db, "appointments", appointmentsValidator);
  const appts = db.collection("appointments");
  await appts.createIndex({ patientId: 1, date: 1, time: 1 });
  await appts.createIndex({ staffId: 1, date: 1, time: 1 }, { name: "staff_slot_active_unique",
    unique: true,
    partialFilterExpression: { status: { $in: ["pending", "approved"] } } });
  await appts.createIndex({ status: 1, date: 1 });

  const collections = [
    ["medicalRecords", medicalRecordsValidator, [{ patientId: 1, dateRecorded: -1 }, { staffId: 1, dateRecorded: -1 }, { appointmentId: 1 }]],
    ["prescriptions", prescriptionsValidator, [{ patientId: 1, prescriptionDate: -1 }, { staffId: 1, prescriptionDate: -1 }]],
    ["prescriptionDetails", prescriptionDetailsValidator, [{ prescriptionId: 1, medicineId: 1 }]],
    ["medicines", medicinesValidator, [{ medicineName: 1 }]],
    ["refillRequests", refillRequestsValidator, [{ patientId: 1, createdAt: -1 }, { staffId: 1, status: 1, createdAt: -1 }]],
    ["medicationRequests", medicationRequestsValidator, [{ patientId: 1, createdAt: -1 }, { status: 1, createdAt: -1 }]],
    ["messages", messagesValidator, [{ patientId: 1, staffId: 1, sentDateTime: 1 }, { appointmentId: 1, sentDateTime: 1 }]],
    ["payments", paymentsValidator, [{ prescriptionId: 1, paymentDate: -1 }]],
    ["medicalHistory", medicalHistoryValidator, [{ patientId: 1, status: 1, updatedAt: -1 }]],
  ];

  for (const [name, validator, indexes] of collections) {
    await ensureCollection(db, name, validator);
    for (const index of indexes) await db.collection(name).createIndex(index);
  }

  // One open refill request per prescription, and one open or paid payment per prescription.
  await db.collection("refillRequests").createIndex({ prescriptionId: 1 }, {
    name: "refill_pending_unique",
    unique: true,
    partialFilterExpression: { status: "pending" },
  });
  await db.collection("payments").createIndex({ prescriptionId: 1 }, {
    name: "payment_active_unique",
    unique: true,
    partialFilterExpression: { paymentStatus: { $in: ["pending", "paid"] } },
  });
  console.log("indexes ready. collections:",
    (await db.listCollections().toArray()).map((c) => c.name).join(", "));
} finally {
  await client.close();
}
