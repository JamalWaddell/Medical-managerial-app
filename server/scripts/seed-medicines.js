import "dotenv/config";
import { MongoClient } from "mongodb";

/* ***********************************************************************
    Adds the clinic's starting medicines to the `medicines` collection.
    Safe to run more than once: a medicine that already exists (matched by
    name) is left exactly as it is, so edited prices and stock survive.

    Descriptions, uses and dosing come from the clinic's medicine list.
    PRICE AND STOCK ARE PLACEHOLDERS: the list does not include them. Set
    the real values in the app (administrator) or with PATCH /api/medicines/:id.
    Side effects are brief, commonly documented ones; have a pharmacist
    review them before the app is used with real patients.
   *********************************************************************** */

const STARTING_STOCK = 100;

const medicineList = [
  {
    medicineName: "Paracetamol",
    medicineType: "Pain reliever / fever reducer (OTC)",
    price: 6.99,
    medicineDescription:
      "Widely used over-the-counter analgesic (pain reliever) and antipyretic (fever reducer) for the temporary relief of mild-to-moderate pain and the reduction of fever. Uses: headaches, migraines, toothaches, backache, period pain and muscle aches.",
    standardDosage:
      "500 mg to 1,000 mg (1 to 2 tablets) every 4 to 6 hours as needed. Leave at least 4 hours between doses. Do not exceed 4,000 mg (4 grams, or 8 standard 500 mg tablets) in any 24-hour period.",
    sideEffects:
      "Rare at recommended doses. Taking more than the maximum can seriously damage the liver. Do not combine with other products that contain paracetamol.",
  },
  {
    medicineName: "Amoxicillin",
    medicineType: "Antibiotic (penicillin)",
    price: 14.99,
    medicineDescription:
      "Broad-spectrum penicillin antibiotic used to treat a wide variety of bacterial infections by stopping the growth of bacteria. Uses: ear, nose and throat infections; respiratory infections such as pneumonia and bronchitis; urinary tract infections (bladder and kidney); bacterial skin and soft tissue infections, including staph; dental and tooth infections such as abscesses.",
    // The source list leaves the dosage blank, so the dose is left to the prescriber.
    standardDosage: "No standard dose listed. The prescriber sets the dose for each patient.",
    sideEffects:
      "Nausea, diarrhea, rash. Do not use with a penicillin allergy. Get urgent help for swelling, hives or trouble breathing.",
  },
  {
    medicineName: "Insulin",
    medicineType: "Hormone (diabetes)",
    price: 39.99,
    medicineDescription:
      "Essential peptide hormone, normally made by the pancreas, that regulates blood glucose by helping cells take up and use glucose. Uses: Type 1 diabetes and Type 2 diabetes.",
    standardDosage:
      "Basal (long-acting) starting dose: typically 10 units per day or 0.1 to 0.2 units/kg/day, adjusted every few days based on fasting blood sugar. Bolus (rapid- or short-acting): based on the carbohydrate content of the meal (commonly 1 unit per 10 to 15 g of carbohydrate) plus a correction dose for high blood sugar. Emergency DKA infusion (medical supervision only): standard adult IV protocol is typically 0.14 units/kg/hour (or a 0.1 unit/kg bolus followed by 0.1 units/kg/hour).",
    sideEffects: "Low blood sugar (hypoglycemia), weight gain, redness or swelling at the injection site.",
  },
  {
    medicineName: "Ibuprofen",
    medicineType: "Anti-inflammatory (NSAID)",
    price: 8.99,
    medicineDescription:
      "Nonsteroidal anti-inflammatory drug (NSAID) used to reduce fever and treat pain or inflammation. Uses: headache, toothache, back pain, arthritis, menstrual cramps and minor injuries.",
    standardDosage: "Adults: maximum 800 mg per dose or 3,200 mg per day (4 maximum doses).",
    sideEffects:
      "Upset stomach, heartburn, nausea. Higher doses or long-term use can cause stomach bleeding, kidney problems and raised blood pressure. Take with food.",
  },
  {
    medicineName: "Jamieson C",
    medicineType: "Vitamin C supplement (chewable)",
    price: 11.99,
    medicineDescription:
      "Chewable vitamin C tablet that provides immune support and antioxidants, suitable for ages 4 and older. Use: immune support.",
    standardDosage:
      "Children 4-8 years: chew 1 tablet daily. Children 9-13 years: chew 1 to 2 tablets daily. Adolescents 14-18 years: chew 1 to 3 tablets daily. Adults: chew 1 to 4 tablets daily.",
    sideEffects: "Usually well tolerated. High doses can cause stomach upset or diarrhea.",
  },
  {
    medicineName: "Panadol",
    medicineType: "Pain reliever / fever reducer (OTC)",
    price: 7.99,
    medicineDescription:
      "Over-the-counter pain reliever and fever reducer containing paracetamol, for mild-to-moderate pain. Uses: headaches and migraines, body and muscular aches, joint pain, menstrual pain, cold and flu, fever reduction.",
    standardDosage:
      "1 to 2 tablets every 4 to 6 hours as needed. Do not exceed 8 tablets (4,000 mg) in a 24-hour period. Leave at least 4 hours between doses.",
    sideEffects:
      "Rare at recommended doses. Contains paracetamol: do not take it with other paracetamol products, and never exceed the daily maximum.",
  },
  {
    medicineName: "Histatussin",
    medicineType: "Cough suppressant / decongestant (OTC)",
    price: 12.99,
    medicineDescription:
      "Over-the-counter multi-symptom medication used as a cough suppressant and respiratory decongestant. Uses: nasal and respiratory congestion; cold, allergy and minor bronchial symptoms.",
    // The source list garbles the fractions for children. The 6-12 and 2-6 amounts below match the mL given
    // there (2.5 mL and 1.25 mL). The list's 24-hour maximum for ages 2-6 ("11.2 teaspoonfuls") is not
    // trustworthy, so it is deliberately not repeated here.
    standardDosage:
      "Adults and children over 12 years: 1 teaspoonful (5 mL) every 4 hours, not to exceed 6 teaspoonfuls in 24 hours. Children 6-12 years: 1/2 teaspoonful (2.5 mL) every 4 hours, not to exceed 3 teaspoonfuls in 24 hours. Children 2-6 years: 1/4 teaspoonful (1.25 mL) every 4 hours; the prescriber sets the 24-hour maximum.",
    sideEffects: "Drowsiness, dizziness, dry mouth. May cause nervousness or trouble sleeping.",
  },
  {
    medicineName: "Amlodipine",
    medicineType: "Calcium channel blocker",
    price: 15.99,
    medicineDescription:
      "Calcium channel blocker used to treat high blood pressure (hypertension) and prevent certain types of chest pain. Uses: high blood pressure, chronic stable angina, vasospastic (Prinzmetal's) angina and coronary artery disease.",
    standardDosage:
      "Typically once daily, usually starting at 5 mg, with adjustment up to 10 mg depending on need. Take at the same time each day, morning or night, with or without food. Do not stop suddenly without talking to your doctor, even if you feel fine, as this can cause blood pressure spikes.",
    sideEffects: "Swollen ankles or feet, dizziness, flushing, headache, tiredness.",
  },
  {
    medicineName: "Cetirizine",
    medicineType: "Antihistamine (OTC)",
    price: 9.99,
    medicineDescription:
      "Antihistamine used to relieve allergy symptoms and chronic hives (urticaria). Uses: sneezing, runny nose, itching of the nose or throat, and red, itchy or watery eyes.",
    standardDosage:
      "Take once a day, with or without food, at around the same time every day. Take exactly as directed; do not take more or less of it, or more often, than prescribed by your doctor.",
    sideEffects: "Drowsiness, dry mouth, tiredness, headache.",
  },
  {
    medicineName: "Lorazepam",
    medicineType: "Benzodiazepine (controlled)",
    price: 18.99,
    medicineDescription:
      "Benzodiazepine that works in the brain to treat symptoms of anxiety. Uses: anxiety, and insomnia caused by anxiety or transient situational stress.",
    standardDosage:
      "Anxiety: adults and children 12 years and older, at first 2 to 3 mg in divided doses per day; older adults, at first 1 to 2 mg in divided doses per day. Insomnia caused by anxiety or transient situational stress: adults and children 12 years and older, 2 to 4 mg as a single dose at bedtime. Children younger than 12 years: use and dose must be determined by your doctor.",
    sideEffects:
      "Drowsiness, dizziness, weakness, confusion. Can cause dependence and withdrawal symptoms. Do not combine with alcohol or opioids.",
  },
];

if (!process.env.MONGODB_URI) throw new Error("Missing required env var MONGODB_URI (see .env.example)");
const client = new MongoClient(process.env.MONGODB_URI);

try {
  await client.connect();
  const medicines = client.db(process.env.DB_NAME || "clinix").collection("medicines");
  const now = new Date();

  const result = await medicines.bulkWrite(
    medicineList.map((medicine) => ({
      updateOne: {
        filter: { medicineName: medicine.medicineName },
        update: { $setOnInsert: { ...medicine, quantityInStock: STARTING_STOCK, createdAt: now, updatedAt: now } },
        upsert: true,
      },
    })),
    { ordered: false },
  );

  const added = result.upsertedCount;
  console.log(`medicines added: ${added}, already present (left unchanged): ${medicineList.length - added}`);
  if (added > 0) console.log("Reminder: prices and stock are placeholders. Set the real values before going live.");
} finally {
  await client.close();
}
