import "dotenv/config";
import { MongoClient } from "mongodb";

/* ***********************************************************************
    Adds sample bills to the database so the administrator Payment Hub
    has something to show: prescriptions (including a refill and a
    patient medication request) in every billing state, with payments.

    Every document this script writes is tagged `sample: true`. Running it
    again removes the previous samples first, so it never piles up
    duplicates and never touches real records. Run with --remove to delete
    the samples without adding new ones.

    Needs at least one patient, one active doctor or nurse, and the seeded
    medicines (npm run db:seed). Sample pickups do not take stock.
   *********************************************************************** */

if (!process.env.MONGODB_URI) throw new Error("Missing required env var MONGODB_URI (see .env.example)");
const client = new MongoClient(process.env.MONGODB_URI);
const removeOnly = process.argv.includes("--remove");

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days) => new Date(Date.now() - days * DAY);
const roundMoney = (value) => Math.round(value * 100) / 100;

// Each scenario becomes one prescription (one bill). `payments` are oldest first.
const scenarios = [
  {
    label: "Completed: paid and picked up",
    medicines: [["Paracetamol", 2], ["Ibuprofen", 1]],
    daysAgo: 21,
    pickupStatus: "picked_up",
    payments: [{ status: "paid", method: "Credit card", daysAgo: 20 }],
  },
  {
    label: "Completed refill: paid and picked up",
    medicines: [["Paracetamol", 2]],
    daysAgo: 6,
    pickupStatus: "picked_up",
    refillOfScenario: 0,
    payments: [{ status: "paid", method: "Cash", daysAgo: 5 }],
  },
  {
    label: "Paid, waiting for pickup",
    medicines: [["Amoxicillin", 1]],
    daysAgo: 3,
    pickupStatus: "approved",
    payments: [{ status: "paid", method: "Debit card", daysAgo: 2 }],
  },
  {
    label: "Paid, waiting for pickup (medication request)",
    medicines: [["Insulin", 2]],
    daysAgo: 2,
    pickupStatus: "approved",
    medicationRequest: true,
    payments: [{ status: "paid", method: "Credit card", daysAgo: 1 }],
  },
  {
    label: "Payment pending confirmation",
    medicines: [["Ibuprofen", 2]],
    daysAgo: 2,
    pickupStatus: "approved",
    payments: [{ status: "pending", method: "Credit card", daysAgo: 0.2 }],
  },
  {
    label: "Unpaid: approved, bill sent",
    medicines: [["Amoxicillin", 1], ["Paracetamol", 1]],
    daysAgo: 1,
    pickupStatus: "approved",
    payments: [],
  },
  {
    label: "Unpaid: last payment attempt failed",
    medicines: [["Insulin", 1]],
    daysAgo: 4,
    pickupStatus: "approved",
    payments: [{ status: "failed", method: "Debit card", daysAgo: 3 }],
  },
  {
    label: "Unpaid: medication request awaiting clinic approval",
    medicines: [["Ibuprofen", 1]],
    daysAgo: 0.1,
    pickupStatus: "pending",
    medicationRequest: true,
    payments: [],
  },
  {
    label: "Refunded after payment",
    medicines: [["Paracetamol", 1]],
    daysAgo: 12,
    pickupStatus: "cancelled",
    payments: [{ status: "refunded", method: "Credit card", daysAgo: 11 }],
  },
  {
    label: "Cancelled before payment",
    medicines: [["Amoxicillin", 2]],
    daysAgo: 9,
    pickupStatus: "cancelled",
    payments: [],
  },
];

async function removeSamples(db) {
  const results = await Promise.all(
    ["payments", "medicationRequests", "prescriptionDetails", "prescriptions"].map(async (name) => [
      name,
      (await db.collection(name).deleteMany({ sample: true })).deletedCount,
    ]),
  );
  const removed = results.filter(([, count]) => count > 0).map(([name, count]) => `${name}: ${count}`);
  console.log(removed.length ? `removed previous samples (${removed.join(", ")})` : "no previous samples to remove");
}

async function addSamples(db) {
  const [patients, staff, medicineRows] = await Promise.all([
    db.collection("users").find({ role: "patient", isActive: { $ne: false } }).limit(5).toArray(),
    db.collection("users").find({ role: "staff", staffRole: { $in: ["doctor", "nurse"] }, isActive: { $ne: false } }).limit(3).toArray(),
    db.collection("medicines").find({}).toArray(),
  ]);
  if (!patients.length) throw new Error("No patient accounts found. Sign up a patient in the app first.");
  if (!staff.length) throw new Error("No active doctor or nurse found. Create or approve a staff account first.");
  const medicineByName = new Map(medicineRows.map((medicine) => [medicine.medicineName, medicine]));
  const missing = [...new Set(scenarios.flatMap((s) => s.medicines.map(([name]) => name)))]
    .filter((name) => !medicineByName.has(name));
  if (missing.length) throw new Error(`Missing medicines: ${missing.join(", ")}. Run npm run db:seed first.`);

  const createdIds = [];
  for (const [index, scenario] of scenarios.entries()) {
    // A refill belongs to the same patient as the prescription it refills.
    const patient = scenario.refillOfScenario !== undefined
      ? createdIds[scenario.refillOfScenario].patient
      : patients[index % patients.length];
    const prescriber = staff[index % staff.length];
    const created = daysAgo(scenario.daysAgo);
    const lastPayment = scenario.payments.at(-1);
    const updated = lastPayment ? daysAgo(lastPayment.daysAgo) : created;

    const { insertedId: prescriptionId } = await db.collection("prescriptions").insertOne({
      patientId: patient._id,
      staffId: prescriber._id,
      prescriptionDate: created,
      pickupStatus: scenario.pickupStatus,
      createdAt: created,
      updatedAt: updated,
      ...(scenario.refillOfScenario !== undefined ? { refillOf: createdIds[scenario.refillOfScenario].prescriptionId } : {}),
      sample: true,
    });

    let amount = 0;
    await db.collection("prescriptionDetails").insertMany(scenario.medicines.map(([name, quantity]) => {
      const medicine = medicineByName.get(name);
      amount += medicine.price * quantity;
      return {
        prescriptionId,
        medicineId: medicine._id,
        dosage: medicine.standardDosage || "As directed by the clinic",
        details: "Sample bill for the Payment Hub",
        quantity,
        createdAt: created,
        sample: true,
      };
    }));
    amount = roundMoney(amount);

    if (scenario.medicationRequest) {
      const [name, quantity] = scenario.medicines[0];
      await db.collection("medicationRequests").insertOne({
        patientId: patient._id,
        medicineId: medicineByName.get(name)._id,
        quantity,
        status: "approved",
        note: "Sample medication request",
        responseNote: "",
        staffId: prescriber._id,
        prescriptionId,
        reviewedAt: created,
        createdAt: created,
        updatedAt: created,
        sample: true,
      });
    }

    for (const payment of scenario.payments) {
      const at = daysAgo(payment.daysAgo);
      await db.collection("payments").insertOne({
        prescriptionId,
        amount,
        paymentDate: at,
        paymentStatus: payment.status,
        paymentMethod: payment.method,
        createdAt: at,
        updatedAt: at,
        sample: true,
      });
    }

    createdIds.push({ prescriptionId, patient });
    console.log(`  ${scenario.label}: $${amount.toFixed(2)} for ${patient.firstName} ${patient.lastName}`);
  }
  console.log(`sample bills added: ${scenarios.length}. Remove them with npm run db:seed-payments -- --remove`);
}

try {
  await client.connect();
  const db = client.db(process.env.DB_NAME || "clinix");
  await removeSamples(db);
  if (!removeOnly) await addSamples(db);
} finally {
  await client.close();
}
