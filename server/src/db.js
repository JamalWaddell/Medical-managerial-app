import { GridFSBucket, MongoClient } from "mongodb";
import { config } from "./config.js";

/* *******************************************
          Connect to MongoDB Database    
   ******************************************* */

// Create a new MongoClient instance using the MongoDB URI from the configuration. 
// This client will be used to connect to the MongoDB server.
const client = new MongoClient(config.mongoUri);
let db;

// The connectDb function connects to the MongoDB server and initializes the database instance.
export async function connectDb() {
  await client.connect();
  db = client.db(config.dbName);
  return db;
}

// Gets the database instance.
export const users = () => db.collection("users");
export const appointments = () => db.collection("appointments");
export const medicalRecords = () => db.collection("medicalRecords");
export const prescriptions = () => db.collection("prescriptions");
export const prescriptionDetails = () => db.collection("prescriptionDetails");
export const medicines = () => db.collection("medicines");
export const refillRequests = () => db.collection("refillRequests");
export const medicationRequests = () => db.collection("medicationRequests");
export const messages = () => db.collection("messages");
export const payments = () => db.collection("payments");
export const medicalHistory = () => db.collection("medicalHistory");

// Patient-uploaded medical documents are stored in the database itself (GridFS), not a third-party service.
export const medicalDocumentsBucket = () => new GridFSBucket(db, { bucketName: "medicalDocuments" });
