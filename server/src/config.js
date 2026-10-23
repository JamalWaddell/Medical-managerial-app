import "dotenv/config";

/* *******************************************
     Loads .env and validates required ones
   ******************************************* */

// This function retrieves the value of an environment variable by name.
function required(name) {
  const value = process.env[name];
// Error handling: if the environment variable is not set, throw an error with a message indicating which variable is missing.
  if (!value) throw new Error(`Missing required env var ${name} (see .env.example)`);
  return value;
}

// The config object contains the application's configuration 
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
