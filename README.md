                        ************************************************
                        *       README: How to boot up CLINIX          *
                        ************************************************

## Requirements

1. Node.js and npm
2. A MongoDB database (local or hosted) and its connection URI (ONLY WHEN SETTING UP PERSONAL DATABASE)
3. For mobile testing: Expo Go on a ios or android device, with the phone and development computer on the same Wi-Fi
4. IDE: VS Code (BEST CHOICE)

## 1. Install the app dependencies

Open Terminal in 'Medical-managerial-app' project folder:

Run:-   npm install


## 2. Install and configure the server

Open a second terminal in the `Medical-managerial-app\server` folder and install its dependencies:


Run:-  npm install

## Then
Create a local environment file from the example:
Copy-Item .env.example    and make a file called '.env'


Edit `server\.env` and set:

- `MONGODB_URI` to your MongoDB connection URI

- `JWT_SECRET` to a long, private random value: Run:- node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

- Keep `DB_NAME=clinix` and `PORT=4000`, unless your setup requires different values

- Set `CLINIC_TIMEZONE` to the clinic's IANA timezone, such as `America/New_York`

Do not commit 'server\.env' or share its secrets.


This uses the connection settings in `server\.env`.

Still in the `Medical-managerial-app\server` terminal, create the database collections and add the starting medicines:


Run:- npm run db:setup
Run:- npm run db:seed


`db:seed` adds the clinic's 10 starting medicines (Paracetamol, Amoxicillin, Insulin, Ibuprofen, Jamieson C, Panadol, Histatussin, Amlodipine, Cetirizine, Lorazepam). It is safe to run again: medicines that already exist are left untouched. The prices and stock levels it sets are PLACEHOLDERS, so an administrator should set the real ones from the Medicine inventory screen. Run `npm run db:setup` again after pulling updates so new validators and indexes are applied.

## 3. Start the API server

In the same `Medical-managerial-app\server` terminal:


Run:-   npm run dev


Leave this terminal running. The API listens on port `4000` by default.

## 4. Start the Expo app

Open a third terminal in the `Medical-managerial-app` project folder:


Run:- npx expo start


When Expo starts:

- **Web:** press `w` in the Expo terminal. (THIS HAS ERRORS, USE APPROACH BELLOW)

- **Android or iOS:** scan the QR code with Expo Go. Keep the phone and computer on the same Wi-Fi so the app can reach the API. (BEST APPROACH)

- **Android emulator:** press `a` if an Android emulator is open. (ONLY IF U HAVE ANDROID EMULATOR)

Keep both the API server and Expo terminals running while testing.

## 5. Create test accounts

Create a patient account through the app's sign-up screen. Sign-up creates patient accounts.

To test staff features, first create an account, then in a server terminal set that account's role. For example:


Run:- npm run set-role -- clinician@example.com staff doctor
Run:- npm run set-role -- someone@example.com admin (NOT TESTED)
Run:- npm run set-role -- dr.smith@example.com patient (Patient IS ALREADY DEFAULT, DONT NEED UNLESS YOU WANT TO CHANGE A USER BACK TO A PATIENT)

For a nurse account, replace `doctor` with `nurse`. Sign out and sign back in after changing an account's role.

## Development Folder overview (Backend and Frontend) (Important)

Comments are given in each file for better understanding overall


- 'server\' contains the API, database setup, and server configuration.
- 'src\app\' contains the app screens and navigation routes.
- 'src\context\' contains shared app state, such as authentication.
- 'src\components\' contains reusable UI components used by screens. (app-tabs.tsx and app-tab-web.tsx Holds the navigation triggers to Home, Appoitnments etc..)
