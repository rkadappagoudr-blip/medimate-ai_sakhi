# MediMate AI — Your Health. Our Priority.

An Intelligent, Accessible, AI-Powered Healthcare Companion.

---

## 🚀 Live Application Access

Both the frontend and backend are configured to bind to `0.0.0.0` (all network interfaces), allowing access from **any device on your local network (phones, tablets, PCs)**:

### 1. From this Computer:
- **Web App (Vite Dev Server)**: [http://localhost:5173](http://localhost:5173)
- **Unified Full-Stack Server**: [http://localhost:3001](http://localhost:3001)
- **API Health Check**: [http://localhost:3001/api/health](http://localhost:3001/api/health)

### 2. From Any Phone / Tablet / Device on Your Local Network (WiFi):
- **Network Web App**: [http://10.100.54.39:5173](http://10.100.54.39:5173)
- **Network Full-Stack App**: [http://10.100.54.39:3001](http://10.100.54.39:3001)

### 3. Share with Teammates Online (Any Network in the World):
- **Live Public Link**: [https://tired-dragons-grow.loca.lt](https://tired-dragons-grow.loca.lt)
- **Tunnel Password**: `157.20.186.194`
- Run `share-online.bat` anytime to generate a new live public URL.
- See [`TEAMMATE_SHARING_GUIDE.md`](./TEAMMATE_SHARING_GUIDE.md) for full instructions on sharing code or links.

---

## ⚡ How to Start Anytime (1-Click)

Whenever you restart your PC or close the terminal, you can start everything anytime:
- **Option 1**: Double-click `start-medimate.bat` located in the project root folder.
- **Option 2**: Run `npm run dev` in PowerShell / terminal.

---

## 🔑 Demo Login Accounts

Both accounts are pre-seeded in the database:

### 1. Patient Account
- **Role**: Patient & Guardian
- **Email**: `patient@medimate.ai`
- **Password**: `Patient@123`

### 2. Verified Doctor Account
- **Role**: Doctor (Cardiologist)
- **Email**: `dr.sharma@medimate.ai`
- **Password**: `Doctor@123`

---

## 🌟 Key Application Features

1. **Role-Selection Landing Screen**:
   - Distinct portals for **Patient**, **Guardian**, and **Doctor**.
   - Relationship-based access model with seamless portal switching without data loss.

2. **Multilingual Sakhi AI Companion**:
   - Floating circular action button accessible across all screens.
   - Text & voice interaction with Kannada (`kn`) and English (`en`) support.
   - Emergency keyword detection with immediate instructions to dial `112`.
   - Read-aloud controls for summaries, navigation, and documents.

3. **Patient Portal**:
   - **Dashboard**: Today's medication tracker, upcoming consultations, recent report summaries.
   - **Structured Profile**: Personal details, age calculation, allergies, chronic conditions, and emergency contacts.
   - **Documents**: Upload, category tagging, search, and secure authenticated downloads.
   - **Medical Reports**: Document processing, OCR/text extraction, and AI-generated plain-language summaries.
   - **Medication Management**: Dosage schedules, tracking taken/skipped doses with timestamps.
   - **Doctor Consultations**: "How are you feeling today?" symptom checker, doctor discovery, and booking.
   - **Diet & Nutrition**: Personalized nutritional advice considering recorded allergies and conditions.
   - **My Guardians**: Multi-guardian invitations, permission management, and revocation.

4. **Guardian Portal**:
   - Connected patients list with authorized record access.
   - Medication and appointment oversight.
   - Care coordination notes and appointment booking on behalf of patients.

5. **Doctor Portal**:
   - Clinical consultation room with schedule review.
   - Diagnostic recording and clinical notes.
   - Digital prescription (Rx) generator with dosage, frequency, and instructions.

