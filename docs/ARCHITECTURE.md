# ForenChain Architecture

```text
Browser
  frontend/ (Vite, vanilla JavaScript)
    ├── Investigator registration/login and role-specific dashboard
    ├── Case management, upload, review, and verification views
    └── HTTP requests to role-protected /api routes
             │
             ▼
  backend/server.js (Node.js + Express)
    ├── Environment-configured admin + scrypt-hashed investigator accounts
    ├── Case ownership, review workflow, and audit API
    ├── Streaming GridFS upload + server-side SHA-256
    └── Local-chain registration and integrity comparison
             │
             ├─────────────┐
             ▼             ▼
  MongoDB
    ├── users, cases, sessions, and audit_logs collections
    ├── evidence collection (case link, statuses, hashes, transaction references)
    └── evidence_files GridFS bucket (file bytes)
                         │
                         ▼
  Hardhat local chain (chain ID 31337)
    └── EvidenceRegistry.sol (hashed evidence ID → SHA-256)
```

Vite serves `frontend/` and proxies `/api` requests to the local Express service on port 3001. The API authenticates administrators using environment-provided credentials and investigators using salted scrypt password hashes. Session IDs are persisted in MongoDB; route authorization and case ownership are enforced server-side.

Evidence bytes remain in MongoDB GridFS. The API computes SHA-256 while streaming uploads and sends only the evidence ID hash and file hash to the Solidity registry. The API computes the hash of files submitted for verification and checks it against both the MongoDB record and on-chain record.

`reviewStatus`, `integrityStatus`, and `blockchainStatus` are stored independently. An administrator approval does not change integrity, and an integrity check does not change the review decision. The local chain is ephemeral; on API startup, saved evidence hashes are reconciled to the freshly deployed local registry.

## Security and integration boundary

Administrator credentials and the session signing secret are provided by an untracked `.env` file. Investigator passwords are stored as salted scrypt hashes. Expiring session IDs are stored in MongoDB so logout invalidates the session. Browser cookies are HTTP-only and SameSite; production cookies use `Secure`. Configure MongoDB least-privilege credentials, TLS, encryption at rest, retention, and backups for deployment.

The local Hardhat accounts and chain are for development only. Do not send funds or use their public test keys on a live network. MongoDB audit events remain off-chain and are not independently tamper-proof.
