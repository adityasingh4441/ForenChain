# ForenChain
<<<<<<< HEAD

A digital forensics evidence-management prototype with Investigator and Administrator roles. Investigators create cases and upload evidence; administrators manage users and cases, review submissions, and monitor integrity and blockchain records.

## Run locally

Install dependencies, configure MongoDB, and start the local Hardhat chain, API, and Vite:

```sh
npm install
cp .env.example .env
# Set MONGODB_URI, ADMIN_PASSWORD, and SESSION_SECRET in .env.
npm run dev:all
```

Set a unique administrator password of at least 12 characters and a random `SESSION_SECRET` of at least 32 characters. The example intentionally provides neither secret. The default username is `admin`; set `ADMIN_USERNAME` to change it. Open the Vite URL (usually <http://localhost:5173>) and sign in as the configured administrator or register an Investigator account. Registration always assigns the Investigator role.

`npm run dev:all` starts all three services. `npm run chain` starts only the local Hardhat chain, `npm run api` starts only the API, and `npm run dev` starts only Vite. The API listens on port 3001 by default, connects to the MongoDB database named `forenchain`, and uses `BLOCKCHAIN_RPC_URL` (default `http://127.0.0.1:8545`). Uploads are limited to 50 MiB by default (`MAX_UPLOAD_BYTES` can change this limit).

## Project structure

```text
.
├── frontend/                  # Browser application (vanilla JavaScript + Vite)
│   ├── index.html
│   └── src/
│       ├── main.js
│       ├── components/
│       ├── data/
│       └── styles/
├── backend/                   # Node.js + Express API
│   └── server.js
├── blockchain/                # Solidity registry and local Hardhat configuration
├── docs/                      # Synopsis, architecture, and usage docs
├── package.json
├── vite.config.js
└── README.md
```

The frontend is currently a vanilla JavaScript app, not a React app. The directory boundaries are ready for the requested frontend/backend/blockchain organization without adding an unneeded framework migration.

## Evidence flow

1. **Investigator registration and login** creates a role-limited account with an HTTP-only session. The Administrator account remains environment-configured.
2. **Case creation** assigns the case to its Investigator. Evidence uploads require an open case owned by that Investigator.
3. **Evidence upload** streams files to MongoDB GridFS while the API calculates SHA-256. The API writes only the evidence ID and hash to the Solidity registry on the local chain.
4. **Administrator review** supports approve, reject, and request-information decisions. Investigators can respond to information requests.
5. **Integrity verification** hashes a submitted file server-side and compares it with both the MongoDB fingerprint and on-chain fingerprint.
6. **Audit history** records case, upload, blockchain, verification, user-access, and review actions in MongoDB.

Review, integrity, and blockchain statuses are independent. Approval is not proof of authenticity, and a successful hash check is not an administrator review decision.

## Account center

The account menu includes editable personal and professional details, profile pictures, notification and display preferences, password changes, TOTP two-factor authentication with single-use recovery codes, active-session revocation, successful login history, and investigator self-deactivation. Administrator identity and investigator role, user ID, and verification state are protected from self-editing. Account changes and security actions are added to the MongoDB audit log.

Email changes are saved immediately because this prototype has no email-verification service. Hindi can be saved as a language preference, but the interface is currently translated only in English; notification preferences are stored but delivery channels are not configured. The `SESSION_SECRET` also encrypts TOTP secrets and hashes recovery codes, so keep it stable: rotating it invalidates existing sessions and prevents existing two-factor credentials from being decrypted or checked.

Use MongoDB credentials with least privilege, TLS, backups, and at-rest encryption for sensitive case material. Administrator credentials and the session secret are not stored in MongoDB or committed to source. The bundled Hardhat chain is ephemeral and for local development only; its displayed accounts are public test accounts and must never be used on a live network. The Solidity registry stores hashes and hashed evidence IDs, not file contents or case details.

## Troubleshooting

If the login page reports that the API on port 3001 is unavailable, confirm MongoDB is running, copy `.env.example` to `.env`, set `ADMIN_PASSWORD` and `SESSION_SECRET`, then start all services with `npm run dev:all`. If blockchain registration fails, check that the local chain on port 8545 is running; failed registrations can be retried from **Blockchain records**. The local chain state is reset when its process restarts, so the API re-deploys the registry and reconciles saved evidence hashes on startup.

See [docs/PROJECT-SYNOPSIS.md](docs/PROJECT-SYNOPSIS.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), and [docs/DOCUMENTATION.md](docs/DOCUMENTATION.md).
=======
<div align="center">

# 🔐 FORENCHAIN

### Blockchain-Based Digital Evidence Management System

<p>
  <b>Securing Digital Evidence. Preserving Trust. Ensuring Integrity.</b>
</p>

<p>
  A blockchain-powered forensic evidence management platform
  designed to ensure authenticity, integrity, transparency,
  and traceability of digital evidence.
</p>

<br/>

![Project Banner](https://capsule-render.vercel.app/api?type=rect&height=220&color=0D1117&text=FORENCHAIN&fontColor=00D4FF&fontSize=55&fontAlignY=45&desc=Blockchain%20Powered%20Digital%20Forensics&descAlignY=70&descColor=FFFFFF)

<br/>

![Blockchain](https://img.shields.io/badge/Blockchain-Ethereum-627EEA?style=for-the-badge&logo=ethereum&logoColor=white)
![Solidity](https://img.shields.io/badge/Smart_Contracts-Solidity-363636?style=for-the-badge&logo=solidity)
![React](https://img.shields.io/badge/Frontend-React-61DAFB?style=for-the-badge&logo=react)
![Node](https://img.shields.io/badge/Backend-Node.js-339933?style=for-the-badge&logo=node.js)
![MongoDB](https://img.shields.io/badge/Database-MongoDB-47A248?style=for-the-badge&logo=mongodb)
![License](https://img.shields.io/badge/Status-In_Development-orange?style=for-the-badge)

<br/>

**[Features](#-key-features) • [Architecture](#-system-architecture) • [Tech Stack](#-technology-stack) • [Installation](#-installation-and-setup) • [Team](#-team)**

</div>

---

# 🧠 About the Project

**ForenChain** is a blockchain-based digital evidence management system that aims to securely manage, store, track, and verify digital evidence throughout its lifecycle.

Traditional digital evidence management systems may face challenges related to unauthorized modifications, integrity verification, accountability, and maintaining reliable evidence history.

ForenChain combines **Blockchain, Cryptographic Hashing, Smart Contracts, and Secure Storage** to create a tamper-evident evidence management workflow.

Each piece of evidence is assigned a unique identity and cryptographic hash. Blockchain-based records help verify whether the evidence has remained unchanged since its registration.

> **Our mission is to bring trust, transparency, and integrity to digital forensic evidence management.**

---

# ⚡ Why ForenChain?

<div align="center">

| 🛡️ | 🔗 | 🔍 | 📜 |
|:---:|:---:|:---:|:---:|
| **Security** | **Blockchain** | **Verification** | **Traceability** |
| Protected evidence records | Decentralized verification | Integrity checking | Transparent activity history |

</div>

---

# 🚀 Key Features

### 🔐 Secure Authentication
Authenticated access to the evidence management platform.

### 📁 Digital Evidence Management
Upload and organize digital evidence such as documents, images, and other supported files.

### 🔗 Blockchain Integration
Register cryptographic evidence fingerprints on blockchain through smart contracts.

### 🔒 Evidence Integrity Verification
Compare file hashes to detect changes in digital evidence.

### 🧾 Chain of Custody
Maintain traceable records of evidence registration and authorized activities.

### 📊 Investigation Dashboard
Monitor cases, evidence records, verification status, and recent activities.

### 👥 Role-Based Access
Different permissions for administrators, investigators, and authorized reviewers.

### 🔎 Evidence Tracking
Track evidence records using unique Evidence IDs.

---

# 🖥️ Application Preview

<div align="center">

### Dashboard

<img src="https://placehold.co/1200x650/0D1117/00D4FF?text=FORENCHAIN+%7C+INVESTIGATION+DASHBOARD" width="95%" alt="ForenChain Dashboard Preview"/>

<br/><br/>

### Evidence Management

<img src="https://placehold.co/1200x650/0D1117/FFFFFF?text=SECURE+DIGITAL+EVIDENCE+MANAGEMENT" width="95%" alt="Evidence Management Preview"/>

<br/><br/>

### Blockchain Verification

<img src="https://placehold.co/1200x650/0D1117/00FFAA?text=BLOCKCHAIN+EVIDENCE+VERIFICATION" width="95%" alt="Blockchain Verification Preview"/>

</div>

> Screenshots will be replaced with actual application screenshots as development progresses.

---

# 🔄 How ForenChain Works

<div align="center">

```mermaid
flowchart TD

A[Investigator Login] --> B[Create / Select Case]

B --> C[Upload Digital Evidence]

C --> D[Generate SHA-256 Hash]

D --> E[Store Evidence Securely]

D --> F[Register Hash on Blockchain]

F --> G[Generate Evidence ID]

G --> H[Track Evidence Records]

H --> I[Verify Evidence Integrity]

I --> J{Hash Comparison}

J -->|Match| K[Evidence Verified]

J -->|Mismatch| L[Verification Failed]

</div>
>>>>>>> 9cfb3ba87c35e87ad23c752e5b7a48eac274dff7
