# MediMate AI — Teammate Sharing & Deployment Guide
> **Tagline:** Your Health. Our Priority.

This guide provides two easy methods to share MediMate AI with teammates, clients, or evaluators so they can view the entire application and add data from anywhere.

---

## Method 1: Live Web Link (Instant Access — No Setup Required)

If your teammate just wants to open the app right now on their laptop or mobile phone without downloading anything:

### 1. Active Public Link
- **Public URL:** [https://tired-dragons-grow.loca.lt](https://tired-dragons-grow.loca.lt)
- **Tunnel Password / Gateway IP:** `157.20.186.194`

### 2. How Your Teammate Connects:
1. Open the link: `https://tired-dragons-grow.loca.lt` in Chrome, Safari, Edge, or Firefox.
2. On the first visit, the secure tunnel will prompt: *"Friendly Reminder: enter your Tunnel Password"*.
3. Type or paste `157.20.186.194` and click **Submit**.
4. MediMate AI loads instantly! They can register a new patient account or use the pre-configured accounts below.

> [!TIP]
> **Need to generate a new live link anytime?**
> Simply double-click `share-online.bat` in the project root directory. It automatically queries your current IP and generates a new secure public URL.

---

## Method 2: Sending the Project Files (ZIP / GitHub)

If you want to send the project files to your teammate so they can run and modify MediMate AI on their own computer:

### Step 1: Prepare the Zip File (Small & Fast)
To keep the zip file light (~15 MB instead of 600 MB):
1. **Do not include `node_modules` folders** (they will be auto-installed by the startup script).
2. Zip the `medemerge` folder (containing `client`, `server`, `shared`, `start-medimate.bat`, and `start-medimate.sh`).

### Step 2: What Your Teammate Does to Run It

#### On Windows:
1. Extract the zip file anywhere on their computer.
2. Ensure [Node.js (v18+)](https://nodejs.org/) is installed.
3. Double-click **`start-medimate.bat`**.
   - *The script will automatically detect missing packages, run `npm install`, compile the client, start the unified full-stack server, and open `http://localhost:3001` in their browser.*

#### On Mac or Linux:
1. Open Terminal in the extracted folder.
2. Run:
   ```bash
   chmod +x start-medimate.sh
   ./start-medimate.sh
   ```
3. The application will start at `http://localhost:3001`.

---

## Pre-Configured Test Accounts

Your teammate can immediately test all 3 specialized portals:

| Portal | Email | Password | Role & Permissions |
|---|---|---|---|
| **Patient Portal** | `patient@medimate.ai` | `Patient@123` | Patient & Guardian profile, access to Sakhi AI, medications, lab reports, appointments |
| **Doctor Portal** | `dr.sharma@medimate.ai` | `Doctor@123` | Senior Cardiologist, review consultation requests, accept/decline appointments, patient records |
| **Guardian Portal** | `guardian@medimate.ai` | `Guardian@123` | Caregiver portal to monitor patient medications, doctor responses, and emergency contacts |

*Or they can click **Register** on the home screen to create a brand new account and add their own medical data.*

---

## How Data is Saved & Synced

- **Database:** MediMate AI uses pure WebAssembly SQLite (`sql.js`), storing all user profiles, appointments, medications, and reports in:
  ```
  server/data/medimate.db
  ```
- **File Uploads:** Uploaded documents (Aadhaar cards, prescriptions, ECG reports, lab results) are securely saved in:
  ```
  server/uploads/
  ```
- Whenever your teammate adds or deletes an appointment, uploads a document, or registers an account, the database updates immediately on disk.

