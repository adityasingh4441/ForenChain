# ForenChain Project Synopsis

## Purpose

ForenChain is a digital-forensics evidence-management prototype. Investigators create cases and submit files; administrators review submissions. File bytes are stored in MongoDB GridFS, SHA-256 fingerprints are recorded in a local Solidity registry, and actions are written to an audit log.

## Current prototype flow

1. Investigators register and sign in; the administrator account is configured in the backend environment.
2. An investigator creates a case and streams evidence and collection metadata to the Express API.
3. The API calculates SHA-256 while storing file bytes in MongoDB GridFS.
4. The API registers the evidence ID and SHA-256 fingerprint on the local chain and stores the transaction reference in MongoDB.
5. An administrator reviews each record and can approve, reject, or request additional information.
6. Verification hashes a submitted file server-side and compares it with the MongoDB and on-chain fingerprints.
7. Case, upload, blockchain, verification, review, and access events appear in the audit history.

## Scope and limitations

Review approval, file integrity, and blockchain registration are separate statuses. Approval is a workflow decision and does not prove that evidence is genuine. The bundled Hardhat chain is ephemeral and for local development only. MongoDB audit events remain off-chain; production use requires a selected network, reviewed contract deployment, secure key management, and hardened storage.
