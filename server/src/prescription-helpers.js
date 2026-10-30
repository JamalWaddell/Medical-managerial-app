import { ObjectId } from "mongodb";
import { z } from "zod";
import { medicines, payments, prescriptionDetails, prescriptions, users } from "./db.js";
import { httpError } from "./slots.js";

/* ***********************************************************************
    Shared helpers for prescriptions: response shaping, totals and stock
   *********************************************************************** */

// Converts a medicine document to the public format.
export function shapeMedicine(medicine) {
  if (!medicine) return null;
  return {
    id: medicine._id.toString(),
    medicineName: medicine.medicineName,
    medicineType: medicine.medicineType,
    price: medicine.price,
    medicineDescription: medicine.medicineDescription,
    quantityInStock: medicine.quantityInStock,
    sideEffects: medicine.sideEffects,
    standardDosage: medicine.standardDosage ?? "",
  };
}

// Rounds a money amount to whole cents.
export const roundMoney = (value) => Math.round(value * 100) / 100;

// Converts a prescription detail (joined with its medicine) to a line item.
function shapeItem(row) {
  return {
    id: row._id.toString(),
    medicineId: row.medicineId.toString(),
    medicine: shapeMedicine(row.medicine),
    dosage: row.dosage,
    details: row.details,
    quantity: row.quantity ?? 1,
  };
}

const personOf = (user) => user && {
  id: user._id.toString(),
  firstName: user.firstName,
  lastName: user.lastName,
};

// The payment that matters for a prescription: a paid one, else a pending one, else the newest.
function currentPayment(rows) {
  const payment = rows.find((row) => row.paymentStatus === "paid") ??
    rows.find((row) => row.paymentStatus === "pending") ?? rows[0];
  if (!payment) return null;
  return {
    id: payment._id.toString(),
    amount: payment.amount,
    paymentStatus: payment.paymentStatus,
    paymentMethod: payment.paymentMethod,
    paymentDate: payment.paymentDate,
  };
}

// Loads the medicine line items for many prescriptions at once.
async function itemsFor(prescriptionIds) {
  return prescriptionDetails().aggregate([
    { $match: { prescriptionId: { $in: prescriptionIds } } },
    { $lookup: { from: "medicines", localField: "medicineId", foreignField: "_id", as: "medicine" } },
    { $unwind: { path: "$medicine", preserveNullAndEmptyArrays: true } },
    { $sort: { createdAt: 1 } },
  ]).toArray();
}

// Adds line items, patient/prescriber names, the total and the payment to prescription documents.
export async function hydrate(rows) {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row._id);
  const peopleIds = new Map();
  for (const row of rows) {
    peopleIds.set(row.patientId.toString(), row.patientId);
    peopleIds.set(row.staffId.toString(), row.staffId);
  }

  const [items, people, paymentRows] = await Promise.all([
    itemsFor(ids),
    users().find({ _id: { $in: [...peopleIds.values()] } })
      .project({ firstName: 1, lastName: 1, staffRole: 1, dateOfBirth: 1 }).toArray(),
    payments().find({ prescriptionId: { $in: ids } }).sort({ createdAt: -1 }).toArray(),
  ]);

  const personById = new Map(people.map((person) => [person._id.toString(), person]));
  const itemsById = new Map();
  for (const item of items) {
    const key = item.prescriptionId.toString();
    if (!itemsById.has(key)) itemsById.set(key, []);
    itemsById.get(key).push(item);
  }
  const paymentsById = new Map();
  for (const payment of paymentRows) {
    const key = payment.prescriptionId.toString();
    if (!paymentsById.has(key)) paymentsById.set(key, []);
    paymentsById.get(key).push(payment);
  }

  return rows.map((row) => {
    const key = row._id.toString();
    const rowItems = itemsById.get(key) ?? [];
    const patient = personById.get(row.patientId.toString());
    const staff = personById.get(row.staffId.toString());
    return {
      id: key,
      patientId: row.patientId.toString(),
      staffId: row.staffId.toString(),
      patient: patient && {
        ...personOf(patient),
        dateOfBirth: patient.dateOfBirth?.toISOString().slice(0, 10) ?? null,
      },
      staff: staff && { ...personOf(staff), staffRole: staff.staffRole },
      prescriptionDate: row.prescriptionDate,
      pickupStatus: row.pickupStatus,
      refillOf: row.refillOf?.toString() ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt ?? row.createdAt,
      details: rowItems.map(shapeItem),
      total: roundMoney(rowItems.reduce((sum, item) => sum + (item.medicine?.price ?? 0) * (item.quantity ?? 1), 0)),
      payment: currentPayment(paymentsById.get(key) ?? []),
    };
  });
}

export async function hydrateOne(row) {
  return (await hydrate([row]))[0];
}

// The amount a patient owes for a prescription, always computed on the server.
export async function prescriptionTotal(prescriptionId) {
  const items = await itemsFor([prescriptionId]);
  return roundMoney(items.reduce((sum, item) => sum + (item.medicine?.price ?? 0) * (item.quantity ?? 1), 0));
}

// Checks that every item names a real medicine, appears once and is in stock.
export async function assertItemsAvailable(items) {
  const seen = new Set();
  for (const item of items) {
    const key = item.medicineId.toString();
    if (seen.has(key)) throw httpError(409, "Each medicine can only be listed once per prescription");
    seen.add(key);
  }
  const found = await medicines().find({ _id: { $in: items.map((item) => item.medicineId) } }).toArray();
  const byId = new Map(found.map((medicine) => [medicine._id.toString(), medicine]));
  for (const item of items) {
    const medicine = byId.get(item.medicineId.toString());
    if (!medicine) throw httpError(404, "Medicine not found");
    if (medicine.quantityInStock < item.quantity) {
      throw httpError(409, `${medicine.medicineName} does not have enough stock (${medicine.quantityInStock} left)`);
    }
  }
}

// Creates a pending prescription and its line items. `items` use ObjectId medicine IDs.
export async function insertPrescription({ patientId, staffId, items, refillOf }) {
  const now = new Date();
  const prescription = {
    patientId,
    staffId,
    prescriptionDate: now,
    pickupStatus: "pending",
    createdAt: now,
    updatedAt: now,
    ...(refillOf ? { refillOf } : {}),
  };
  const { insertedId } = await prescriptions().insertOne(prescription);
  try {
    if (items.length) {
      await prescriptionDetails().insertMany(items.map((item) => ({
        prescriptionId: insertedId,
        medicineId: item.medicineId,
        dosage: item.dosage,
        details: item.details ?? "",
        quantity: item.quantity ?? 1,
        createdAt: now,
      })));
    }
  } catch (err) {
    // Do not leave an empty prescription behind if its items could not be saved.
    await prescriptionDetails().deleteMany({ prescriptionId: insertedId });
    await prescriptions().deleteOne({ _id: insertedId });
    throw err;
  }
  return { ...prescription, _id: insertedId };
}

// Takes stock for every line item of a prescription, undoing partial changes if any item runs short.
export async function takeStock(items) {
  const taken = [];
  try {
    for (const item of items) {
      const result = await medicines().updateOne(
        { _id: item.medicineId, quantityInStock: { $gte: item.quantity ?? 1 } },
        { $inc: { quantityInStock: -(item.quantity ?? 1) }, $set: { updatedAt: new Date() } },
      );
      if (!result.matchedCount) {
        throw httpError(409, `${item.medicine?.medicineName ?? "A medicine"} does not have enough stock`);
      }
      taken.push(item);
    }
  } catch (err) {
    for (const item of taken) {
      await medicines().updateOne({ _id: item.medicineId }, { $inc: { quantityInStock: item.quantity ?? 1 } });
    }
    throw err;
  }
}

// Loads the line items (with medicines) of one prescription, for stock handling.
export const rawItemsFor = (prescriptionId) => itemsFor([prescriptionId]);

// Strict 24-character hex ID (ObjectId.isValid also accepts any 12-character string).
export const objectIdString = (message) => z.string().regex(/^[0-9a-fA-F]{24}$/, message);

// A medicine line item as sent by the app.
export const itemSchema = z.object({
  medicineId: objectIdString("Choose a valid medicine"),
  dosage: z.string().trim().min(1, "Dosage is required").max(500),
  details: z.string().trim().max(500).default(""),
  quantity: z.number().int().min(1, "Quantity must be at least 1").max(99).default(1),
});

// Converts a parsed item to database types.
export const toItem = (item) => ({ ...item, medicineId: new ObjectId(item.medicineId) });
