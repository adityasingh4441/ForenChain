# ForenChain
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
