import "dotenv/config";

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var ${name} (see .env.example)`);
  return value;
}

export const config = {
  mongoUri: required("MONGODB_URI"),
  dbName: process.env.DB_NAME || "clinix",
  jwtSecret: required("JWT_SECRET"),
  port: Number(process.env.PORT) || 4000,
  timezone: process.env.CLINIC_TIMEZONE || "UTC",
  // Bookable slots: every `slotMinutes` between opening and closing (clinic local time).
  openingTime: "08:00",
  closingTime: "17:00",
  slotMinutes: 30,
  maxBookingDaysAhead: 60,
};
