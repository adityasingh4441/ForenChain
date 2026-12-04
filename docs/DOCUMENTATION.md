# ForenChain Documentation

## Requirements

- Node.js and npm
- MongoDB (local or hosted)
- A modern browser

## Setup

```sh
npm install
cp .env.example .env
```

Set `MONGODB_URI`, `ADMIN_PASSWORD`, and `SESSION_SECRET` in `.env`. Choose an administrator password with at least 12 characters and a random session secret with at least 32 characters. `ADMIN_USERNAME` defaults to `admin`. Optionally set `API_PORT` (default `3001`), `MONGODB_DATABASE` (default `forenchain`), `MAX_UPLOAD_BYTES` (default 50 MiB), and `BLOCKCHAIN_RPC_URL` (default `http://127.0.0.1:8545`).

## Run

```sh
npm run dev:all
```

Vite prints the frontend URL (normally `http://localhost:5173`). `npm run dev:all` starts the local Hardhat chain, API, and frontend. Use `npm run chain`, `npm run api`, or `npm run dev` to start an individual service, `npm run build` to create the production frontend in `dist/`, and `npm run preview` to preview that build.

## User flow

- Sign in with the environment-configured administrator account or register an Investigator account.
- Investigators create cases; evidence uploads must be attached to an open case owned by that Investigator.
- The server calculates SHA-256 while storing files in GridFS, then registers the evidence ID and hash in the local Solidity registry.
- Administrators approve, reject, or request additional information. Investigators can respond to information requests.
- Verification hashes the submitted file server-side and compares it with the MongoDB and blockchain fingerprints.
- The audit log records case, evidence, verification, account-access, and review events in MongoDB.

MongoDB must be available for the API to start. Protected API routes enforce roles and case ownership. Review, integrity, and blockchain statuses are independent. The default upload and verification size limit is 50 MiB; change `MAX_UPLOAD_BYTES` to tune it.

## Current limitations

The bundled local blockchain is ephemeral and intended for development only. Its test accounts are public, and the API reconciles hashes after a local-chain restart. The contract stores hashes, not evidence files or case details. Production deployment requires a separately reviewed network, contract deployment, account/key management, and MongoDB security configuration.
