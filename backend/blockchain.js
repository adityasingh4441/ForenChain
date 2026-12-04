import { readFile } from 'node:fs/promises';
import { Contract, ContractFactory, JsonRpcProvider, keccak256, toUtf8Bytes } from 'ethers';
import solc from 'solc';

const expectedChainId = 31337n;
const contractPath = new URL('../blockchain/EvidenceRegistry.sol', import.meta.url);

function compileContract(source) {
  const input = {
    language: 'Solidity',
    sources: { 'EvidenceRegistry.sol': { content: source } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } }
    }
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = output.errors?.filter(item => item.severity === 'error') || [];
  if (errors.length) {
    throw new Error(`Unable to compile EvidenceRegistry.sol: ${errors.map(item => item.message).join('\n')}`);
  }
  const artifact = output.contracts?.['EvidenceRegistry.sol']?.EvidenceRegistry;
  if (!artifact?.evm.bytecode.object) throw new Error('EvidenceRegistry.sol did not produce deployment bytecode.');
  return artifact;
}

export async function connectLocalChain(rpcUrl, savedAddress = null) {
  const provider = new JsonRpcProvider(rpcUrl);
  let network;
  let lastError;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      network = await provider.getNetwork();
      break;
    } catch (error) {
      lastError = error;
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  if (!network) {
    await provider.destroy();
    throw new Error(`Local blockchain RPC is unavailable at ${rpcUrl}: ${lastError?.message || 'connection failed'}`);
  }
  if (network.chainId !== expectedChainId) {
    await provider.destroy();
    throw new Error(`Expected local chain ID ${expectedChainId}, received ${network.chainId}.`);
  }

  const source = await readFile(contractPath, 'utf8');
  const artifact = compileContract(source);
  const signer = await provider.getSigner(0);
  let address = savedAddress;
  let deploymentTxHash = null;
  if (address && await provider.getCode(address) === '0x') address = null;

  let contract;
  if (address) {
    contract = new Contract(address, artifact.abi, signer);
  } else {
    contract = await new ContractFactory(artifact.abi, artifact.evm.bytecode.object, signer).deploy();
    await contract.waitForDeployment();
    address = await contract.getAddress();
    deploymentTxHash = contract.deploymentTransaction()?.hash || null;
  }

  return { provider, contract, address, deploymentTxHash, chainId: Number(network.chainId) };
}

export function evidenceKey(id) {
  return keccak256(toUtf8Bytes(id));
}

export function normalizeHash(hash) {
  const normalized = String(hash || '').replace(/^0x/i, '').replace(/\s/g, '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(normalized)) throw new Error('Evidence fingerprint must be a SHA-256 hash.');
  return `0x${normalized}`;
}

export async function registerEvidence(chain, id, hash) {
  const transaction = await chain.contract.registerEvidence(evidenceKey(id), normalizeHash(hash));
  const receipt = await transaction.wait();
  if (!receipt || receipt.status !== 1) throw new Error('Blockchain registration transaction failed.');
  return { transactionHash: receipt.hash, blockNumber: receipt.blockNumber };
}

export async function getRegisteredHash(chain, id) {
  const hash = await chain.contract.getEvidenceHash(evidenceKey(id));
  return hash === `0x${'0'.repeat(64)}` ? null : hash.toLowerCase();
}
