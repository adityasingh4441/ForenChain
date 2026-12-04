# Local Blockchain Integration

`EvidenceRegistry.sol` stores a one-way hash of an evidence ID and its SHA-256 file fingerprint. Only the contract deployer can register a record; evidence bytes, case details, and investigator information stay in MongoDB.

`npm run dev:all` starts a Hardhat local chain with chain ID `31337`. The API compiles and deploys the registry, saves its address in MongoDB, and records the transaction hash and block number for each evidence registration. When the ephemeral chain restarts, the API redeploys the contract and reconciles stored fingerprints.

The local Hardhat accounts use public development keys. This setup is strictly for local testing—never send funds to those accounts or reuse them on a public network. A public-chain deployment requires separate review of privacy, fees, contract administration, network selection, wallet custody, and recovery procedures.
