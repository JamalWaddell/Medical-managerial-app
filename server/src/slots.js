import { config } from "./config.js";

/* **************************************************
    Creates and validates bookable appointment slots    
   ************************************************** */

// Converts a "HH:mm" string to the number of minutes.
const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

// Helper function to create an HTTP error with a given status code and message.
const pad = (n) => String(n).padStart(2, "0");

// All bookable "HH:mm" slots in a day.
export function daySlots() {
  const slots = [];
  const end = toMinutes(config.closingTime);
  for (let m = toMinutes(config.openingTime); m + config.slotMinutes <= end; m += config.slotMinutes) {
    slots.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  }
  return slots;
}

// Current date ("YYYY-MM-DD") and time ("HH:mm") in the clinic's timezone. 
export function clinicNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: config.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type) => parts.find((p) => p.type === type).value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

// True if the date/time is not strictly in the future (clinic local time).
export function isPast(date, time) {
  const now = clinicNow();
  return date < now.date || (date === now.date && time <= now.time);
}

// Adds days to a "YYYY-MM-DD" string.
export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Validates that a string is a real date in "YYYY-MM-DD" format.
export function isValidDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  return new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
}

// Throws an HTTP-friendly error if the slot cannot be booked.
export function assertBookable(date, time) {
  if (!isValidDate(date)) throw httpError(400, "Date must be a real date in YYYY-MM-DD format");
  if (!daySlots().includes(time)) {
    throw httpError(400, `Time must be a ${config.slotMinutes}-minute slot between ${config.openingTime} and ${config.closingTime}`);
  }
  if (isPast(date, time)) throw httpError(400, "That time has already passed");
  if (date > addDays(clinicNow().date, config.maxBookingDaysAhead)) {
    throw httpError(400, `Appointments can only be booked ${config.maxBookingDaysAhead} days ahead`);
  }
}

// Helper function to create an HTTP error with a given status code and message.
export function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}
