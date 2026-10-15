import { MongoClient } from "mongodb";
import { config } from "./config.js";

const client = new MongoClient(config.mongoUri);
let db;

export async function connectDb() {
  await client.connect();
  db = client.db(config.dbName);
  return db;
}

export const users = () => db.collection("users");
export const appointments = () => db.collection("appointments");
