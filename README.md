# Clinix

Clinix is a mobile app for running a single medical clinic. Patients book appointments, request medicines and refills, pay bills, keep their medical history up to date and message their care team. Doctors and nurses manage appointments, prescriptions and medical records and chat with patients. Administrators manage users, medicine stock and payments.

- **App:** Expo (React Native), runs on Android and iOS (`src/`)
- **API server:** Node.js and Express (`server/`)
- **Database:** MongoDB (MongoDB Atlas or a local MongoDB server)

---

## Features

### Patients
- Sign up, sign in, and reset a forgotten password
- Book, reschedule and cancel appointments
- View prescriptions, request refills, and request medicines from the clinic catalogue
- See bills and pay for prescriptions
- View medical records and export them
- Keep a medical history of past and current conditions
- Chat with their doctor or nurse about an appointment, or message any doctor or nurse directly

### Doctors and nurses
- Approve and manage appointments
- Write prescriptions, approve refills and medicine requests, and mark prescriptions as picked up
- Create and view medical records
- Search for a patient to view their medical history
- Search for a patient and start a direct chat, or reply from the Chat tab
- Adjust medicine stock

### Administrators
- Dashboard with clinic activity and a **Payment Hub** showing every bill (unpaid, pending confirmation, paid, completed, refunded) and whether its prescription has been picked up
- Confirm, fail or refund payments
- Manage patient, staff and administrator accounts, approve practitioner applications, and issue temporary passwords
- Manage the medicine inventory (prices and stock)

---

## Requirements

| What | Version / notes |
|---|---|
| Node.js and npm | Node.js 22 LTS or newer (tested with Node.js 24) |
| MongoDB | A MongoDB Atlas cluster (free tier is fine) or a local MongoDB server, and its connection URI |
| Phone | Android or iOS with the **Expo Go** app installed (for Expo SDK 58), on the **same Wi-Fi** as the computer |
| Editor (optional) | VS Code |

Optional: an Android emulator (Android Studio) or iOS Simulator (macOS with Xcode) instead of a phone.

---

## Installation

The project has two parts that are installed separately: the app (project root) and the API server (`server` folder).

### 1. Get the code

```bash
git clone https://github.com/JamalWaddell/Medical-managerial-app.git
cd Medical-managerial-app
```

### 2. Install the app dependencies

In the project folder:

```bash
npm install
```

### 3. Install the server dependencies

Open a second terminal in the `server` folder:

```bash
cd server
npm install
```

### 4. Configure the server

Create `server/.env` by copying the example file:

```bash
# Windows (PowerShell)
Copy-Item .env.example .env
# macOS / Linux
cp .env.example .env
```

Then edit `server/.env`:

| Variable | What to set |
|---|---|
| `MONGODB_URI` | Your MongoDB connection URI, e.g. `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/` |
| `JWT_SECRET` | A long random secret. Generate one with `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` |
| `DB_NAME` | Leave as `clinix` |
| `PORT` | Leave as `4000` |
| `CLINIC_TIMEZONE` | The clinic's IANA time zone, e.g. `America/Port_of_Spain` or `America/New_York` |

> Never commit `server/.env` or share its contents. It is already listed in `.gitignore`.

**Using MongoDB Atlas?** In Atlas, open **Network Access** and add your computer's IP address (or `0.0.0.0/0` for testing). If your IP is not allowed, the server fails to start with a connection or timeout error.

### 5. Set up the database

Still in the `server` folder:

```bash
npm run db:setup   # creates the collections, validation rules and indexes
npm run db:seed    # adds the 10 starting medicines
```

- `db:seed` adds Paracetamol, Amoxicillin, Insulin, Ibuprofen, Jamieson C, Panadol, Histatussin, Amlodipine, Cetirizine and Lorazepam. It is safe to run again; existing medicines are left alone. Prices and stock are placeholders that an administrator can change from the Inventory screen.
- Run `npm run db:setup` again whenever you pull updates, so new rules and indexes are applied.

---

## Running Clinix

Two terminals must stay open: one for the API server and one for the app.

### 1. Start the API server

In the `server` folder:

```bash
npm run dev
```

You should see `Clinix API listening on http://localhost:4000`. Leave it running.

### 2. Start the app

In the project folder:

```bash
npx expo start
```

Then:
- **Phone (recommended):** scan the QR code with Expo Go (Android) or the Camera app (iOS). The phone must be on the same Wi-Fi as the computer.
- **Android emulator:** press `a`.
- **iOS Simulator (macOS only):** press `i`.
- **Web:** press `w`. The web version is not fully supported; use a phone or emulator for testing.

The app finds the API server automatically on the computer that runs Expo (port 4000).

---

## First-time setup: accounts

1. **Create an administrator.** Sign up in the app as a patient, then in the `server` folder run:
   ```bash
   npm run set-role -- you@example.com admin
   ```
   Sign out and sign back in to get the administrator screens.
2. **Add doctors and nurses.** Either sign up as a **Practitioner** and approve the application as an administrator (Dashboard → Practitioner applications), or set the role directly:
   ```bash
   npm run set-role -- doctor@example.com staff doctor
   npm run set-role -- nurse@example.com staff nurse
   ```
3. **Patients** sign up from the app's sign-up screen. Patient accounts are active straight away.

Notes:
- Practitioner accounts can't see any patient or clinic data until an administrator approves them.
- Deleting an account disables sign-in but keeps its appointments, prescriptions, payments and records.
- **Forgotten passwords:** the user taps "Forgot password?" on the login screen; an administrator sees the request in the Users tab and generates an 8-character temporary password to give to the user. It works once and expires after one hour.
- Clinix represents one clinic; there is no multi-clinic support.

### Optional: sample payments

To fill the Payment Hub with example bills (paid, picked up, pending, failed, refunded and unpaid), first create at least one patient and one doctor or nurse and run `db:seed`, then in the `server` folder:

```bash
npm run db:seed-payments            # add (or replace) the sample bills
npm run db:seed-payments -- --remove  # remove them again
```

Sample bills are marked as samples and never touch real records.

---

## Server commands

Run these in the `server` folder.

| Command | What it does |
|---|---|
| `npm run dev` | Starts the API and restarts it when files change |
| `npm start` | Starts the API (no auto-restart), for a deployed server |
| `npm run db:setup` | Creates or updates collections, validation rules and indexes |
| `npm run db:seed` | Adds the starting medicines |
| `npm run db:seed-payments` | Adds sample payments (`-- --remove` deletes them) |
| `npm run set-role -- <email> <patient\|staff\|admin> [doctor\|nurse]` | Changes a user's role |

## App commands

Run these in the project folder.

| Command | What it does |
|---|---|
| `npx expo start` | Starts the app's development server |
| `npx expo lint` | Checks the code for problems |
| `npx tsc --noEmit` | Type-checks the code |

---

## Hosted version: online server and Android APK

Instead of running the server on your own computer, the API can be hosted online (Render, free plan) and the app installed as an Android APK. Users then only need the APK, with no setup.

### 1. Allow the hosted server into MongoDB Atlas
Render's free plan has no fixed IP address, so in Atlas open **Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`). The database is still protected by its username and password.

### 2. Deploy the API on Render
1. Sign in at [render.com](https://render.com) with GitHub.
2. Choose **New → Blueprint** and select this repository. Render reads `render.yaml` and creates the `clinix-api` web service.
3. When asked, paste the MongoDB connection string into `MONGODB_URI`. (`JWT_SECRET` is generated automatically.)
4. When the deploy finishes, open `https://<your-service>.onrender.com/api/health`. It should show `{"ok":true}`.

The free plan sleeps after about 15 minutes without use; the first request after that takes up to a minute while it wakes.

### 3. Build the APK with EAS
1. Put your Render address in `eas.json` under `build.preview.env.EXPO_PUBLIC_API_URL` (no trailing slash).
2. In the project folder:
   ```bash
   npx eas-cli@latest login
   npx eas-cli@latest init
   npx eas-cli@latest build -p android --profile preview
   ```
3. When the build finishes, EAS shows a link and QR code. Open it on an Android phone to download and install the APK (allow "install unknown apps" when asked).

### Running the app against a hosted server during development
Create a `.env` file in the project folder (not `server`) with `EXPO_PUBLIC_API_URL=https://<your-service>.onrender.com`, then restart `npx expo start`.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Server stops with a MongoDB connection or timeout error | Check `MONGODB_URI`, and in Atlas add your IP under **Network Access** |
| Server says `Missing required env var` | `server/.env` is missing or a value is empty; see step 4 |
| App says it **can't reach the server** | Make sure `npm run dev` is running, the phone and computer are on the same Wi-Fi, and the computer's firewall allows Node.js on port 4000 |
| QR code won't connect | Try `npx expo start --tunnel`, or put both devices on the same network |
| Changed role but screens didn't change | Sign out and sign back in |
| A feature fails after pulling updates | Run `npm install` in both folders and `npm run db:setup` in `server` |

---

## Project structure

```
Medical-managerial-app/
├── src/
│   ├── app/          Screens and navigation (Expo Router: every file is a screen)
│   ├── components/   Reusable UI pieces (app-tabs.tsx holds the tab navigation)
│   ├── context/      Shared app state, such as sign-in
│   ├── constants/    Colours, spacing and theme
│   ├── hooks/        Shared React hooks
│   └── lib/          API client and formatting helpers
├── assets/           Images, icons and fonts
├── server/
│   ├── src/          API: routes, database connection, sign-in checks
│   ├── scripts/      Database setup, seeding and role tools
│   └── .env.example  Template for server settings
└── app.json          App name, icons and Expo settings
```

Each file has comments explaining what it does.
