import { createHash, createHmac, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { basename } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import Busboy from 'busboy';
import express from 'express';
import { GridFSBucket, MongoClient, ObjectId } from 'mongodb';
import 'dotenv/config';
import { decryptTotpSecret, encryptTotpSecret, generateTotpSecret, hashRecoveryCode, matchingTotpCounter, verifyTotp } from './account-security.js';
import { connectLocalChain, getRegisteredHash, normalizeHash, registerEvidence } from './blockchain.js';

const app = express();
const port = Number(process.env.API_PORT || 3001);
const mongoUri = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DATABASE || 'forenchain';
const adminUsername = process.env.ADMIN_USERNAME;
const adminPassword = process.env.ADMIN_PASSWORD;
const sessionSecret = process.env.SESSION_SECRET;
const maxUploadBytes = Number(process.env.MAX_UPLOAD_BYTES || 50 * 1024 * 1024);
const sessionDurationSeconds = 8 * 60 * 60;
const chainRpcUrl = process.env.BLOCKCHAIN_RPC_URL || 'http://127.0.0.1:8545';
const scrypt = promisify(scryptCallback);

if (!mongoUri) {
  console.error('Missing MONGODB_URI. Copy .env.example to .env and configure MongoDB.');
  process.exit(1);
}
if (!adminUsername || !adminPassword || adminPassword.length < 12) {
  console.error('Set ADMIN_USERNAME and an ADMIN_PASSWORD of at least 12 characters in .env.');
  process.exit(1);
}
if (!sessionSecret || sessionSecret.length < 32) {
  console.error('Set SESSION_SECRET to a random value of at least 32 characters in .env.');
  process.exit(1);
}
if (!Number.isSafeInteger(maxUploadBytes) || maxUploadBytes < 1) {
  console.error('MAX_UPLOAD_BYTES must be a positive safe integer.');
  process.exit(1);
}

app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

const client = new MongoClient(mongoUri);
await client.connect();
const db = client.db(databaseName);
const evidence = db.collection('evidence');
const users = db.collection('users');
const cases = db.collection('cases');
const sessions = db.collection('admin_sessions');
const auditLogs = db.collection('audit_logs');
const settings = db.collection('settings');
const accountSettings = db.collection('account_settings');
const files = new GridFSBucket(db, { bucketName: 'evidence_files' });
const profilePictures = new GridFSBucket(db, { bucketName: 'profile_pictures' });
await evidence.createIndex({ id: 1 }, { unique: true });
await evidence.createIndex({ createdAt: -1 });
await evidence.createIndex({ caseId: 1, createdAt: -1 });
await users.createIndex({ usernameNormalized: 1 }, { unique: true });
await users.createIndex({ emailNormalized: 1 }, { unique: true });
await cases.createIndex({ id: 1 }, { unique: true });
await cases.createIndex({ ownerId: 1, createdAt: -1 });
await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
await sessions.createIndex({ userId: 1, createdAt: -1 });
await auditLogs.createIndex({ createdAt: -1 });

const loginAttempts = new Map();
const loginChallenges = new Map();
const totpEncryptionKey = createHmac('sha256', sessionSecret).update('ForenChain TOTP encryption v1').digest();
let blockchain = null;
const defaultPreferences = {
  notifications: { evidenceUpdates: true, caseUpdates: true, securityAlerts: true },
  theme: 'dark',
  language: 'en'
};
const initialsFor = (name) => name.split(/[\s@._-]+/).filter(Boolean).map(part => part[0]).slice(0, 2).join('').toUpperCase();
const formatHash = (hex) => hex.match(/.{1,8}/g).join(' ');
const formatSize = (size) => size < 1024 * 1024
  ? `${Math.max(1, Math.round(size / 1024))} KB`
  : `${(size / 1024 / 1024).toFixed(1)} MB`;
const dateLabel = (date) => new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const timeLabel = (date) => new Date(date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

function safeEqual(value, expected) {
  const actual = Buffer.from(value);
  const target = Buffer.from(expected);
  return actual.length === target.length && timingSafeEqual(actual, target);
}

function loginIsThrottled(key, now = Date.now()) {
  const attempt = loginAttempts.get(key);
  return Boolean(attempt && now - attempt.startedAt < 15 * 60 * 1000 && attempt.count >= 10);
}

function recordFailedLogin(key, now = Date.now()) {
  const previous = loginAttempts.get(key);
  const attempt = previous && now - previous.startedAt < 15 * 60 * 1000
    ? previous
    : { startedAt: now, count: 0 };
  attempt.count += 1;
  loginAttempts.set(key, attempt);
}

function accountKey(user) {
  return user.role === 'admin' ? `admin:${user.username}` : `investigator:${user.userId}`;
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `forenchain_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`);
}

async function getAccountSnapshot(user) {
  const key = accountKey(user);
  const [stored, accountUser] = await Promise.all([
    accountSettings.findOne({ _id: key }),
    user.role === 'investigator'
      ? users.findOne({ _id: new ObjectId(user.userId), active: true })
      : Promise.resolve(null)
  ]);
  if (user.role === 'investigator' && !accountUser) throw Object.assign(new Error('Your account is unavailable.'), { statusCode: 404 });

  const preferences = stored?.preferences || {};
  return {
    user: {
      username: accountUser?.username || user.username,
      email: accountUser?.email || user.email || null,
      userId: user.userId || null,
      role: user.role,
      createdAt: accountUser?.createdAt || null
    },
    profile: stored?.profile || {},
    preferences: {
      ...defaultPreferences,
      ...preferences,
      notifications: { ...defaultPreferences.notifications, ...preferences.notifications }
    },
    security: { totpEnabled: Boolean(stored?.security?.totpEnabled) },
    avatarUrl: stored?.avatarFileId ? '/api/account/avatar' : null
  };
}

async function verifyCurrentPassword(user, password) {
  if (typeof password !== 'string') return false;
  if (user.role === 'admin') return safeEqual(user.username, adminUsername) && safeEqual(password, adminPassword);
  if (!ObjectId.isValid(user.userId)) return false;
  const record = await users.findOne({ _id: new ObjectId(user.userId), active: true }, { projection: { passwordHash: 1 } });
  return Boolean(record && await verifyPassword(password, record.passwordHash));
}

async function recordLogin(user, req) {
  await audit('Account login', user.username, user.userId || user.username, user, 'check', {
    userAgent: String(req.headers['user-agent'] || 'Unknown browser').slice(0, 200)
  });
}

function sessionToken(user, sid, expiresAt) {
  const payload = Buffer.from(JSON.stringify({
    ...user,
    sid,
    expiresAt
  })).toString('base64url');
  const signature = createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function getSession(req) {
  const cookie = req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith('forenchain_session='));
  const token = cookie?.slice('forenchain_session='.length);
  if (!token) return null;

  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;
  const expected = createHmac('sha256', sessionSecret).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    const role = data.role || (data.username === adminUsername ? 'admin' : null);
    if (typeof data.username !== 'string' || !['admin', 'investigator'].includes(role)
      || (role === 'admin' && data.username !== adminUsername)
      || (role === 'investigator' && typeof data.userId !== 'string')
      || typeof data.sid !== 'string' || !Number.isFinite(data.expiresAt) || data.expiresAt <= Date.now()) return null;
    return { username: data.username, userId: data.userId || null, role, sid: data.sid };
  } catch {
    return null;
  }
}

async function authenticate(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  const session = getSession(req);
  if (!session) return res.status(401).json({ error: 'Sign-in is required.' });
  try {
    const active = await sessions.findOne({
      sid: session.sid,
      username: session.username,
      expiresAt: { $gt: new Date() }
    });
    if (!active) return res.status(401).json({ error: 'Your session has expired. Sign in again.' });
    await sessions.updateOne({ _id: active._id }, { $set: { lastSeenAt: new Date() } });
    if (session.role === 'investigator') {
      if (!ObjectId.isValid(session.userId)) return res.status(401).json({ error: 'Your account is unavailable.' });
      const user = await users.findOne({ _id: new ObjectId(session.userId), active: true });
      if (!user) return res.status(401).json({ error: 'Your account is unavailable.' });
      req.user = { username: user.username, userId: String(user._id), email: user.email, role: 'investigator', sid: session.sid };
    } else {
      req.user = { username: session.username, userId: null, role: 'admin', sid: session.sid };
    }
    next();
  } catch (error) {
    console.error('Failed to validate session:', error);
    res.status(500).json({ error: 'Unable to validate the session.' });
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Sign-in is required.' });
    if (req.user.role !== role) return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    next();
  };
}

function toClientRecord(record) {
  const { _id, fileId, createdAt, events, sizeBytes, ...publicRecord } = record;
  const legacyIntegrity = record.status === 'Verified' ? 'Verified'
    : record.status === 'Integrity mismatch' ? 'Verification Failed'
      : 'Not Verified';
  return {
    ...publicRecord,
    mimeType: record.mimeType || 'application/octet-stream',
    hash: formatHash(normalizeHash(record.hash).slice(2)),
    reviewStatus: record.reviewStatus || 'Pending',
    integrityStatus: record.integrityStatus || legacyIntegrity,
    blockchainStatus: record.blockchainStatus || 'Pending',
    hasFile: Boolean(fileId),
    size: Number.isFinite(sizeBytes) ? formatSize(sizeBytes) : 'Unknown',
    date: dateLabel(createdAt),
    time: timeLabel(createdAt)
  };
}

function toClientCase(record) {
  const { _id, createdAt, ...clientRecord } = record;
  return { ...clientRecord, createdAt: new Date(createdAt).toISOString(), date: dateLabel(createdAt) };
}

function publicUser(user) {
  return {
    id: String(user._id),
    username: user.username,
    email: user.email,
    role: 'investigator',
    active: user.active,
    createdAt: user.createdAt
  };
}

async function audit(action, item, id, user, kind = 'add', extra = {}) {
  const event = {
    action,
    item,
    id,
    person: user.username,
    userId: user.userId || null,
    initials: initialsFor(user.username),
    role: user.role,
    kind,
    createdAt: new Date(),
    ...extra
  };
  await auditLogs.insertOne(event);
  return event;
}

async function evidenceEvent(id, action, user, kind, extra = {}) {
  const event = await audit(action, extra.item || id, id, user, kind, extra);
  await evidence.updateOne({ id }, { $push: { events: event } });
  return event;
}

async function createSession(user, req, res) {
  const sid = randomUUID();
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + sessionDurationSeconds * 1000);
  const sessionUser = { username: user.username, role: user.role, ...(user.userId ? { userId: user.userId } : {}) };
  await sessions.insertOne({
    sid,
    ...sessionUser,
    createdAt,
    lastSeenAt: createdAt,
    userAgent: String(req.headers['user-agent'] || 'Unknown browser').slice(0, 200),
    expiresAt
  });
  try {
    await recordLogin(user, req);
  } catch (error) {
    try {
      await sessions.deleteOne({ sid });
    } catch (cleanupError) {
      console.error('Failed to remove a session after login-history recording failed:', cleanupError);
    }
    throw error;
  }
  setSessionCookie(res, sessionToken(sessionUser, sid, expiresAt.getTime()));
  return { username: user.username, role: user.role, userId: user.userId || null, email: user.email || null };
}

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scrypt(password, salt, 64);
  return `${salt}:${Buffer.from(derived).toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  const [salt, expectedHex, extra] = String(storedHash || '').split(':');
  if (!salt || !expectedHex || extra) return false;
  const actual = Buffer.from(await scrypt(password, salt, 64));
  const expected = Buffer.from(expectedHex, 'hex');
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `forenchain_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${sessionDurationSeconds}${secure}`);
}

async function ensureBlockchain() {
  if (blockchain) return blockchain;
  const saved = await settings.findOne({ _id: 'local-chain' });
  blockchain = await connectLocalChain(chainRpcUrl, saved?.contractAddress || null);
  await settings.updateOne(
    { _id: 'local-chain' },
    { $set: { contractAddress: blockchain.address, chainId: blockchain.chainId, updatedAt: new Date() } },
    { upsert: true }
  );
  if (blockchain.deploymentTxHash) {
    console.log(`EvidenceRegistry deployed at ${blockchain.address} (${blockchain.deploymentTxHash})`);
  }
  return blockchain;
}

async function registerOnChain(record, user) {
  try {
    const chain = await ensureBlockchain();
    const existingHash = await getRegisteredHash(chain, record.id);
    if (existingHash && existingHash !== normalizeHash(record.hash)) {
      throw new Error('The local chain already contains a different fingerprint for this evidence ID.');
    }
    const transaction = existingHash
      ? { transactionHash: record.blockchainTxHash || null, blockNumber: record.blockNumber || null }
      : await registerEvidence(chain, record.id, record.hash);
    const changes = {
      blockchainStatus: 'Registered',
      contractAddress: chain.address,
      blockchainError: null,
      blockchainTxHash: transaction.transactionHash,
      blockNumber: transaction.blockNumber,
      blockchainRegisteredAt: record.blockchainRegisteredAt || new Date()
    };
    await evidence.updateOne({ id: record.id }, { $set: changes });
    if (!existingHash) {
      await evidenceEvent(record.id, 'Evidence hash registered on local blockchain', user, 'transfer', {
        item: record.title,
        transactionHash: transaction.transactionHash,
        blockNumber: transaction.blockNumber
      });
    }
    return await evidence.findOne({ id: record.id });
  } catch (error) {
    console.error(`Blockchain registration failed for ${record.id}:`, error);
    await evidence.updateOne({ id: record.id }, {
      $set: { blockchainStatus: 'Failed', blockchainError: 'Local-chain registration failed. Retry after checking the chain service.' }
    });
    await evidenceEvent(record.id, 'Blockchain registration failed', user, 'review', { item: record.title });
    return await evidence.findOne({ id: record.id });
  }
}

async function hasEvidenceAccess(record, user) {
  return user.role === 'admin' || (record.uploaderId && record.uploaderId === user.userId);
}

function hashIncomingFile(req) {
  return new Promise((resolve, reject) => {
    let fileCount = 0;
    let uploadError = null;
    let result = null;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    let parser;
    try {
      parser = Busboy({ headers: req.headers, limits: { fileSize: maxUploadBytes, files: 1, fields: 0, parts: 1 } });
    } catch {
      return fail(Object.assign(new Error('Choose a file to verify.'), { statusCode: 400 }));
    }

    parser.on('file', (name, stream) => {
      fileCount += 1;
      if (name !== 'file' || fileCount > 1) {
        uploadError ||= Object.assign(new Error('Upload exactly one file using the file field.'), { statusCode: 400 });
        stream.resume();
        return;
      }
      const digest = createHash('sha256');
      stream.on('data', chunk => digest.update(chunk));
      stream.on('limit', () => {
        uploadError ||= Object.assign(new Error(`File exceeds the ${formatSize(maxUploadBytes)} verification limit.`), { statusCode: 413 });
      });
      stream.on('end', () => { result = digest.digest('hex'); });
    });
    parser.on('field', () => {
      uploadError ||= Object.assign(new Error('Verification accepts one file and no form fields.'), { statusCode: 400 });
    });
    parser.on('error', () => fail(Object.assign(new Error('Invalid multipart verification request.'), { statusCode: 400 })));
    parser.on('close', () => {
      if (settled) return;
      if (uploadError) return fail(uploadError);
      if (fileCount !== 1 || !result) return fail(Object.assign(new Error('Choose a file to verify.'), { statusCode: 400 }));
      settled = true;
      resolve(result);
    });
    req.pipe(parser);
  });
}

app.get('/api/config', (_req, res) => {
  res.json({
    maxUploadBytes,
    blockchain: 'local-development-chain',
    blockchainAvailable: Boolean(blockchain),
    blockchainContract: blockchain?.address || null
  });
});

app.post('/api/auth/register', async (req, res) => {
  const { username, email, password } = req.body || {};
  if (typeof username !== 'string' || !username.trim()) {
    return res.status(400).json({ error: 'Enter a username.' });
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.length > 254) {
    return res.status(400).json({ error: 'Enter a valid email address.' });
  }
  if (typeof password !== 'string' || !password) {
    return res.status(400).json({ error: 'Enter a password.' });
  }

  const normalizedUsername = username.trim().toLowerCase();
  const normalizedEmail = email.trim().toLowerCase();
  try {
    const user = {
      username: username.trim(),
      usernameNormalized: normalizedUsername,
      email: email.trim(),
      emailNormalized: normalizedEmail,
      passwordHash: await hashPassword(password),
      active: true,
      role: 'investigator',
      createdAt: new Date()
    };
    const result = await users.insertOne(user);
    await audit('Investigator account created', user.username, String(result.insertedId), {
      username: user.username,
      userId: String(result.insertedId),
      role: 'investigator'
    });
    const sessionUser = { username: user.username, userId: String(result.insertedId), email: user.email, role: 'investigator' };
    res.status(201).json({ user: await createSession(sessionUser, req, res) });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'That username or email address is already registered.' });
    console.error('Failed to register investigator:', error);
    res.status(500).json({ error: 'Unable to create the investigator account.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const now = Date.now();
  const key = req.ip || 'unknown';
  if (loginIsThrottled(key, now)) {
    return res.status(429).json({ error: 'Too many sign-in attempts. Try again in 15 minutes.' });
  }

  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Enter a username and password.' });
  }

  try {
    let sessionUser = null;
    if (safeEqual(username, adminUsername) && safeEqual(password, adminPassword)) {
      sessionUser = { username: adminUsername, role: 'admin' };
    } else {
      const normalizedLogin = username.trim().toLowerCase();
      const user = await users.findOne({
        $or: [{ usernameNormalized: normalizedLogin }, { emailNormalized: normalizedLogin }]
      });
      if (user?.active && await verifyPassword(password, user.passwordHash)) {
        sessionUser = { username: user.username, userId: String(user._id), email: user.email, role: 'investigator' };
      }
    }

    if (!sessionUser) {
      recordFailedLogin(key, now);
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const account = await accountSettings.findOne({ _id: accountKey(sessionUser) });
    if (account?.security?.totpEnabled) {
      for (const [id, challenge] of loginChallenges) {
        if (challenge.expiresAt <= now) loginChallenges.delete(id);
      }
      const challengeId = randomBytes(32).toString('base64url');
      loginChallenges.set(challengeId, { user: sessionUser, expiresAt: now + 5 * 60 * 1000, attempts: 0 });
      return res.json({ twoFactorRequired: true, challengeId });
    }
    loginAttempts.delete(key);
    res.json({ user: await createSession(sessionUser, req, res) });
  } catch (error) {
    console.error('Failed to sign in:', error);
    res.status(500).json({ error: 'Unable to start a session.' });
  }
});

app.post('/api/auth/login/2fa', async (req, res) => {
  const key = req.ip || 'unknown';
  if (loginIsThrottled(key)) {
    return res.status(429).json({ error: 'Too many sign-in attempts. Try again in 15 minutes.' });
  }
  const { challengeId, code } = req.body || {};
  const challenge = typeof challengeId === 'string' ? loginChallenges.get(challengeId) : null;
  if (!challenge || challenge.expiresAt <= Date.now() || challenge.attempts >= 5) {
    if (typeof challengeId === 'string') loginChallenges.delete(challengeId);
    return res.status(401).json({ error: 'The sign-in challenge expired. Sign in again.' });
  }
  if (typeof code !== 'string' || code.length > 32) {
    return res.status(400).json({ error: 'Enter an authenticator or recovery code.' });
  }
  if (challenge.inProgress) return res.status(409).json({ error: 'This sign-in attempt is already being verified.' });
  challenge.inProgress = true;

  try {
    const stored = await accountSettings.findOne({ _id: accountKey(challenge.user) });
    const security = stored?.security;
    if (!security?.totpEnabled || !security.totpSecret) {
      loginChallenges.delete(challengeId);
      return res.status(401).json({ error: 'Two-factor sign-in is unavailable. Sign in again.' });
    }
    const secret = decryptTotpSecret(security.totpSecret, totpEncryptionKey);
    const matchedCounter = matchingTotpCounter(secret, code);
    let valid = matchedCounter !== null;
    if (valid) {
      const consumed = await accountSettings.updateOne(
        {
          _id: accountKey(challenge.user),
          'security.totpEnabled': true,
          $or: [
            { 'security.lastTotpCounter': { $exists: false } },
            { 'security.lastTotpCounter': { $lt: matchedCounter } }
          ]
        },
        { $set: { 'security.lastTotpCounter': matchedCounter } }
      );
      valid = Boolean(consumed.matchedCount);
    }
    let usedRecoveryHash = null;
    if (!valid) {
      const recoveryHash = hashRecoveryCode(code, sessionSecret);
      usedRecoveryHash = security.recoveryCodeHashes?.find(value => safeEqual(value, recoveryHash)) || null;
      valid = Boolean(usedRecoveryHash);
    }
    if (!valid) {
      challenge.inProgress = false;
      challenge.attempts += 1;
      recordFailedLogin(key);
      if (challenge.attempts >= 5) loginChallenges.delete(challengeId);
      return res.status(401).json({ error: 'Invalid authentication code.' });
    }
    if (challenge.user.role === 'investigator') {
      const activeUser = await users.findOne({ _id: new ObjectId(challenge.user.userId), active: true }, { projection: { _id: 1 } });
      if (!activeUser) {
        loginChallenges.delete(challengeId);
        return res.status(401).json({ error: 'Your account is unavailable.' });
      }
    }
    if (usedRecoveryHash) {
      const consumed = await accountSettings.updateOne(
        { _id: accountKey(challenge.user), 'security.recoveryCodeHashes': usedRecoveryHash },
        { $pull: { 'security.recoveryCodeHashes': usedRecoveryHash } }
      );
      if (!consumed.matchedCount) {
        challenge.inProgress = false;
        challenge.attempts += 1;
        recordFailedLogin(key);
        return res.status(401).json({ error: 'That recovery code has already been used.' });
      }
    }
    loginAttempts.delete(key);
    loginChallenges.delete(challengeId);
    return res.json({ user: await createSession(challenge.user, req, res) });
  } catch (error) {
    challenge.inProgress = false;
    console.error('Failed to complete two-factor sign-in:', error);
    res.status(500).json({ error: 'Unable to complete two-factor sign-in.' });
  }
});

app.get('/api/auth/me', authenticate, (req, res) => {
  const { sid, ...user } = req.user;
  res.json({ user });
});

app.post('/api/auth/logout', async (req, res) => {
  try {
    const session = getSession(req);
    if (session) {
      await sessions.deleteOne({ sid: session.sid });
      await audit('Account logout', session.username, session.userId || session.username, session, 'check');
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to end session:', error);
    res.status(500).json({ error: 'Unable to end the session.' });
  }
});

app.get('/api/account', authenticate, async (req, res) => {
  try {
    res.json(await getAccountSnapshot(req.user));
  } catch (error) {
    console.error('Failed to load account settings:', error);
    res.status(error.statusCode || 500).json({ error: error.statusCode ? error.message : 'Unable to load account settings.' });
  }
});

app.patch('/api/account/profile', authenticate, async (req, res) => {
  const { currentPassword, identity = {}, profile = {} } = req.body || {};
  if (!identity || typeof identity !== 'object' || Array.isArray(identity)
    || !profile || typeof profile !== 'object' || Array.isArray(profile)) {
    return res.status(400).json({ error: 'Provide valid account profile details.' });
  }
  if (req.user.role === 'admin' && (Object.hasOwn(identity, 'username') || Object.hasOwn(identity, 'email'))) {
    return res.status(403).json({ error: 'Administrator username and email are environment-managed.' });
  }

  const profileLimits = {
    fullName: 120,
    phoneNumber: 32,
    organization: 120,
    department: 120,
    designation: 120,
    investigatorId: 80
  };
  const profileUpdate = {};
  for (const [field, limit] of Object.entries(profileLimits)) {
    if (!Object.hasOwn(profile, field)) continue;
    if (typeof profile[field] !== 'string' || profile[field].trim().length > limit) {
      return res.status(400).json({ error: `${field} must be ${limit} characters or fewer.` });
    }
    profileUpdate[field] = profile[field].trim();
  }

  const identityUpdate = {};
  if (Object.hasOwn(identity, 'username')) {
    if (typeof identity.username !== 'string' || !identity.username.trim()) {
      return res.status(400).json({ error: 'Enter a username.' });
    }
    identityUpdate.username = identity.username.trim();
    identityUpdate.usernameNormalized = identityUpdate.username.toLowerCase();
  }
  if (Object.hasOwn(identity, 'email')) {
    if (typeof identity.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity.email.trim()) || identity.email.trim().length > 254) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    identityUpdate.email = identity.email.trim();
    identityUpdate.emailNormalized = identityUpdate.email.toLowerCase();
  }
  if (!Object.keys(profileUpdate).length && !Object.keys(identityUpdate).length) {
    return res.status(400).json({ error: 'Change at least one profile field.' });
  }
  try {
    if (!await verifyCurrentPassword(req.user, currentPassword)) {
      return res.status(403).json({ error: 'Enter your current password to save profile changes.' });
    }
    const key = accountKey(req.user);
    if (Object.keys(profileUpdate).length) {
      const updates = Object.fromEntries(Object.entries(profileUpdate).map(([field, value]) => [`profile.${field}`, value]));
      await accountSettings.updateOne({ _id: key }, { $set: { ...updates, updatedAt: new Date() } }, { upsert: true });
    }
    if (Object.keys(identityUpdate).length) {
      await users.updateOne({ _id: new ObjectId(req.user.userId), active: true }, { $set: identityUpdate });
      req.user.username = identityUpdate.username || req.user.username;
      req.user.email = identityUpdate.email || req.user.email;
    }
    await audit('Account profile updated', req.user.username, req.user.userId || req.user.username, req.user, 'review', {
      changedFields: [...Object.keys(profileUpdate), ...Object.keys(identityUpdate).filter(field => !field.endsWith('Normalized'))]
    });
    res.json(await getAccountSnapshot(req.user));
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'That username or email address is already in use.' });
    console.error('Failed to update account profile:', error);
    res.status(500).json({ error: 'Unable to update account profile.' });
  }
});

app.patch('/api/account/preferences', authenticate, async (req, res) => {
  const { notifications, theme, language } = req.body || {};
  const notificationKeys = ['evidenceUpdates', 'caseUpdates', 'securityAlerts'];
  if (!notifications || typeof notifications !== 'object' || Array.isArray(notifications)
    || notificationKeys.some(key => typeof notifications[key] !== 'boolean')
    || !['dark', 'light', 'system'].includes(theme)
    || !['en', 'hi'].includes(language)) {
    return res.status(400).json({ error: 'Choose valid notification, theme, and language preferences.' });
  }
  try {
    const preferences = {
      notifications: Object.fromEntries(notificationKeys.map(key => [key, notifications[key]])),
      theme,
      language
    };
    await accountSettings.updateOne(
      { _id: accountKey(req.user) },
      { $set: { preferences, updatedAt: new Date() } },
      { upsert: true }
    );
    await audit('Account preferences updated', req.user.username, req.user.userId || req.user.username, req.user, 'review');
    res.json({ preferences });
  } catch (error) {
    console.error('Failed to update account preferences:', error);
    res.status(500).json({ error: 'Unable to save account preferences.' });
  }
});

app.get('/api/account/sessions', authenticate, async (req, res) => {
  try {
    const owner = req.user.role === 'admin'
      ? { role: 'admin', username: req.user.username }
      : { userId: req.user.userId };
    const activeSessions = await sessions.find({ ...owner, expiresAt: { $gt: new Date() } })
      .sort({ createdAt: -1 }).toArray();
    res.json(activeSessions.map(session => ({
      id: session.sid,
      current: session.sid === req.user.sid,
      userAgent: session.userAgent || 'Unknown browser',
      createdAt: session.createdAt,
      lastSeenAt: session.lastSeenAt || session.createdAt,
      expiresAt: session.expiresAt
    })));
  } catch (error) {
    console.error('Failed to load active sessions:', error);
    res.status(500).json({ error: 'Unable to load active sessions.' });
  }
});

app.delete('/api/account/sessions/:id', authenticate, async (req, res) => {
  if (!/^[\da-f-]{36}$/i.test(req.params.id)) return res.status(400).json({ error: 'Choose a valid session.' });
  try {
    const owner = req.user.role === 'admin'
      ? { role: 'admin', username: req.user.username }
      : { userId: req.user.userId };
    const result = await sessions.deleteOne({ sid: req.params.id, ...owner });
    if (!result.deletedCount) return res.status(404).json({ error: 'Session not found or already revoked.' });
    const current = req.params.id === req.user.sid;
    await audit('Account session revoked', req.user.username, req.params.id, req.user, 'review');
    if (current) clearSessionCookie(res);
    res.json({ ok: true, current });
  } catch (error) {
    console.error('Failed to revoke account session:', error);
    res.status(500).json({ error: 'Unable to revoke this session.' });
  }
});

app.get('/api/account/login-history', authenticate, async (req, res) => {
  try {
    const owner = req.user.role === 'admin'
      ? { username: req.user.username, role: 'admin' }
      : { userId: req.user.userId };
    const events = await auditLogs.find({ action: 'Account login', ...owner })
      .sort({ createdAt: -1 }).limit(50).toArray();
    res.json(events.map(event => ({
      id: event.id,
      createdAt: event.createdAt,
      userAgent: event.userAgent || 'Unknown browser'
    })));
  } catch (error) {
    console.error('Failed to load login history:', error);
    res.status(500).json({ error: 'Unable to load login history.' });
  }
});

app.post('/api/account/password', authenticate, async (req, res) => {
  if (req.user.role !== 'investigator') {
    return res.status(403).json({ error: 'Administrator password is managed through ADMIN_PASSWORD in the local environment.' });
  }
  const { currentPassword, newPassword } = req.body || {};
  if (typeof newPassword !== 'string' || !newPassword) {
    return res.status(400).json({ error: 'Enter a new password.' });
  }
  try {
    if (!await verifyCurrentPassword(req.user, currentPassword)) {
      return res.status(403).json({ error: 'Current password is incorrect.' });
    }
    if (safeEqual(currentPassword, newPassword)) {
      return res.status(400).json({ error: 'Choose a new password different from your current password.' });
    }
    const passwordHash = await hashPassword(newPassword);
    await users.updateOne({ _id: new ObjectId(req.user.userId), active: true }, { $set: { passwordHash } });
    await sessions.deleteMany({ userId: req.user.userId, sid: { $ne: req.user.sid } });
    await audit('Account password changed', req.user.username, req.user.userId, req.user, 'review');
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to change account password:', error);
    res.status(500).json({ error: 'Unable to change account password.' });
  }
});

app.post('/api/account/totp/setup', authenticate, async (req, res) => {
  const { currentPassword } = req.body || {};
  try {
    if (!await verifyCurrentPassword(req.user, currentPassword)) {
      return res.status(403).json({ error: 'Enter your current password to configure two-factor authentication.' });
    }
    const key = accountKey(req.user);
    const existing = await accountSettings.findOne({ _id: key }, { projection: { security: 1 } });
    if (existing?.security?.totpEnabled) return res.status(409).json({ error: 'Two-factor authentication is already enabled.' });
    const secret = generateTotpSecret();
    await accountSettings.updateOne(
      { _id: key },
      { $set: { 'security.pendingTotpSecret': encryptTotpSecret(secret, totpEncryptionKey), 'security.pendingTotpExpiresAt': new Date(Date.now() + 10 * 60 * 1000), updatedAt: new Date() } },
      { upsert: true }
    );
    const label = encodeURIComponent(`ForenChain:${req.user.username}`);
    const issuer = encodeURIComponent('ForenChain');
    const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
    res.json({ secret, uri, expiresInSeconds: 600 });
  } catch (error) {
    console.error('Failed to start two-factor setup:', error);
    res.status(500).json({ error: 'Unable to start two-factor setup.' });
  }
});

app.post('/api/account/totp/enable', authenticate, async (req, res) => {
  const { code } = req.body || {};
  try {
    const key = accountKey(req.user);
    const stored = await accountSettings.findOne({ _id: key }, { projection: { security: 1 } });
    const security = stored?.security;
    if (!security?.pendingTotpSecret || !security.pendingTotpExpiresAt || security.pendingTotpExpiresAt <= new Date()) {
      return res.status(409).json({ error: 'Start two-factor setup again; the setup key expired.' });
    }
    const secret = decryptTotpSecret(security.pendingTotpSecret, totpEncryptionKey);
    const matchedCounter = matchingTotpCounter(secret, code);
    if (matchedCounter === null) return res.status(400).json({ error: 'That authenticator code is invalid.' });
    const recoveryCodes = Array.from({ length: 10 }, () => randomBytes(6).toString('hex').toUpperCase());
    await accountSettings.updateOne(
      { _id: key },
      {
        $set: {
          'security.totpEnabled': true,
          'security.totpSecret': encryptTotpSecret(secret, totpEncryptionKey),
          'security.recoveryCodeHashes': recoveryCodes.map(value => hashRecoveryCode(value, sessionSecret)),
          'security.lastTotpCounter': matchedCounter,
          updatedAt: new Date()
        },
        $unset: { 'security.pendingTotpSecret': '', 'security.pendingTotpExpiresAt': '' }
      }
    );
    await audit('Two-factor authentication enabled', req.user.username, req.user.userId || req.user.username, req.user, 'review');
    res.json({ ok: true, recoveryCodes });
  } catch (error) {
    console.error('Failed to enable two-factor authentication:', error);
    res.status(500).json({ error: 'Unable to enable two-factor authentication.' });
  }
});

app.post('/api/account/totp/disable', authenticate, async (req, res) => {
  const { currentPassword, code } = req.body || {};
  try {
    if (!await verifyCurrentPassword(req.user, currentPassword)) {
      return res.status(403).json({ error: 'Current password is incorrect.' });
    }
    const key = accountKey(req.user);
    const stored = await accountSettings.findOne({ _id: key }, { projection: { security: 1 } });
    if (!stored?.security?.totpEnabled || !stored.security.totpSecret) {
      return res.status(409).json({ error: 'Two-factor authentication is not enabled.' });
    }
    if (!verifyTotp(decryptTotpSecret(stored.security.totpSecret, totpEncryptionKey), code)) {
      return res.status(400).json({ error: 'Enter a valid authenticator code to disable two-factor authentication.' });
    }
    await accountSettings.updateOne(
      { _id: key },
      { $unset: { security: '' }, $set: { updatedAt: new Date() } }
    );
    await audit('Two-factor authentication disabled', req.user.username, req.user.userId || req.user.username, req.user, 'review');
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to disable two-factor authentication:', error);
    res.status(500).json({ error: 'Unable to disable two-factor authentication.' });
  }
});

app.post('/api/account/deactivate', authenticate, async (req, res) => {
  if (req.user.role !== 'investigator') {
    return res.status(403).json({ error: 'The environment-configured administrator account cannot be deactivated here.' });
  }
  const { currentPassword, code, confirmation } = req.body || {};
  if (confirmation !== 'DEACTIVATE') {
    return res.status(400).json({ error: 'Type DEACTIVATE to confirm account deactivation.' });
  }
  try {
    if (!await verifyCurrentPassword(req.user, currentPassword)) {
      return res.status(403).json({ error: 'Current password is incorrect.' });
    }
    const key = accountKey(req.user);
    const stored = await accountSettings.findOne({ _id: key }, { projection: { security: 1 } });
    if (stored?.security?.totpEnabled
      && !verifyTotp(decryptTotpSecret(stored.security.totpSecret, totpEncryptionKey), code)) {
      return res.status(403).json({ error: 'Enter a valid authenticator code to deactivate your account.' });
    }
    await audit('Account deactivated', req.user.username, req.user.userId, req.user, 'review');
    await users.updateOne({ _id: new ObjectId(req.user.userId) }, { $set: { active: false, deactivatedAt: new Date() } });
    await sessions.deleteMany({ userId: req.user.userId });
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (error) {
    console.error('Failed to deactivate account:', error);
    res.status(500).json({ error: 'Unable to deactivate this account.' });
  }
});

app.get('/api/account/avatar', authenticate, async (req, res) => {
  try {
    const stored = await accountSettings.findOne(
      { _id: accountKey(req.user) },
      { projection: { avatarFileId: 1, avatarMimeType: 1 } }
    );
    if (!stored?.avatarFileId || !['image/jpeg', 'image/png', 'image/webp'].includes(stored.avatarMimeType)) {
      return res.status(404).json({ error: 'Profile picture not found.' });
    }
    res.setHeader('Content-Type', stored.avatarMimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    const stream = profilePictures.openDownloadStream(stored.avatarFileId);
    stream.on('error', error => {
      console.error('Failed to read profile picture:', error);
      if (!res.headersSent) res.status(404).end();
      else res.destroy(error);
    });
    stream.pipe(res);
  } catch (error) {
    console.error('Failed to load profile picture:', error);
    res.status(500).json({ error: 'Unable to load profile picture.' });
  }
});

app.put('/api/account/avatar', authenticate, express.raw({
  type: ['image/jpeg', 'image/png', 'image/webp'],
  limit: '2mb'
}), async (req, res) => {
  const buffer = req.body;
  const contentType = req.headers['content-type'];
  const isPng = Buffer.isBuffer(buffer) && buffer.length >= 8
    && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = Buffer.isBuffer(buffer) && buffer.length >= 3
    && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp = Buffer.isBuffer(buffer) && buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  const mimeType = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : isWebp ? 'image/webp' : null;
  if (!Buffer.isBuffer(buffer) || !mimeType || mimeType !== contentType) {
    return res.status(400).json({ error: 'Upload a valid JPEG, PNG, or WebP profile picture no larger than 2 MiB.' });
  }

  try {
    const key = accountKey(req.user);
    const previous = await accountSettings.findOne({ _id: key }, { projection: { avatarFileId: 1 } });
    const fileId = new ObjectId();
    const upload = profilePictures.openUploadStreamWithId(fileId, `profile-${req.user.userId || req.user.username}`, {
      metadata: { ownerKey: key, mimeType }
    });
    await pipeline(Readable.from([buffer]), upload);
    await accountSettings.updateOne(
      { _id: key },
      { $set: { avatarFileId: fileId, avatarMimeType: mimeType, updatedAt: new Date() } },
      { upsert: true }
    );
    if (previous?.avatarFileId) await profilePictures.delete(previous.avatarFileId);
    await audit('Profile picture updated', req.user.username, req.user.userId || req.user.username, req.user, 'review');
    res.json({ avatarUrl: '/api/account/avatar' });
  } catch (error) {
    console.error('Failed to update profile picture:', error);
    res.status(500).json({ error: 'Unable to update profile picture.' });
  }
});

app.get('/api/users', authenticate, requireRole('admin'), async (_req, res) => {
  try {
    const records = await users.find({}, { projection: { passwordHash: 0, usernameNormalized: 0, emailNormalized: 0 } })
      .sort({ createdAt: -1 }).toArray();
    res.json(records.map(publicUser));
  } catch (error) {
    console.error('Failed to load users:', error);
    res.status(500).json({ error: 'Unable to load investigators.' });
  }
});

app.patch('/api/users/:id', authenticate, requireRole('admin'), async (req, res) => {
  if (!ObjectId.isValid(req.params.id) || typeof req.body?.active !== 'boolean') {
    return res.status(400).json({ error: 'Choose a valid investigator account and active state.' });
  }
  try {
    const result = await users.updateOne({ _id: new ObjectId(req.params.id) }, { $set: { active: req.body.active } });
    if (!result.matchedCount) return res.status(404).json({ error: 'Investigator account not found.' });
    const user = await users.findOne({ _id: new ObjectId(req.params.id) });
    await audit(req.body.active ? 'Investigator account enabled' : 'Investigator account disabled', user.username, String(user._id), req.user, 'review');
    res.json(publicUser(user));
  } catch (error) {
    console.error('Failed to update investigator account:', error);
    res.status(500).json({ error: 'Unable to update the investigator account.' });
  }
});

app.get('/api/cases', authenticate, async (req, res) => {
  try {
    const query = req.user.role === 'admin' ? {} : { ownerId: req.user.userId };
    const records = await cases.find(query).sort({ createdAt: -1 }).toArray();
    res.json(records.map(toClientCase));
  } catch (error) {
    console.error('Failed to load cases:', error);
    res.status(500).json({ error: 'Unable to load cases.' });
  }
});

app.post('/api/cases', authenticate, requireRole('investigator'), async (req, res) => {
  const { name, description } = req.body || {};
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 160) {
    return res.status(400).json({ error: 'Case name is required and must be 160 characters or fewer.' });
  }
  if (typeof description !== 'string' || !description.trim() || description.trim().length > 2000) {
    return res.status(400).json({ error: 'Case description is required and must be 2,000 characters or fewer.' });
  }
  try {
    const now = new Date();
    const record = {
      id: `CASE-${now.getFullYear()}-${randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`,
      name: name.trim(),
      description: description.trim(),
      ownerId: req.user.userId,
      createdBy: req.user.username,
      status: 'Open',
      createdAt: now
    };
    await cases.insertOne(record);
    await audit('Investigation case created', record.name, record.id, req.user, 'add');
    res.status(201).json(toClientCase(record));
  } catch (error) {
    console.error('Failed to create case:', error);
    res.status(500).json({ error: 'Unable to create the case.' });
  }
});

app.patch('/api/cases/:id', authenticate, requireRole('admin'), async (req, res) => {
  if (!['Open', 'Closed'].includes(req.body?.status)) {
    return res.status(400).json({ error: 'Case status must be Open or Closed.' });
  }
  try {
    const result = await cases.updateOne({ id: req.params.id }, { $set: { status: req.body.status } });
    if (!result.matchedCount) return res.status(404).json({ error: 'Case not found.' });
    const record = await cases.findOne({ id: req.params.id });
    await audit(`Case ${req.body.status.toLowerCase()}`, record.name, record.id, req.user, 'review');
    res.json(toClientCase(record));
  } catch (error) {
    console.error('Failed to update case:', error);
    res.status(500).json({ error: 'Unable to update the case.' });
  }
});

app.get('/api/evidence', authenticate, async (req, res) => {
  try {
    const query = req.user.role === 'admin' ? {} : { uploaderId: req.user.userId };
    const records = await evidence.find(query).sort({ createdAt: -1 }).toArray();
    res.json(records.map(toClientRecord));
  } catch (error) {
    console.error('Failed to load evidence:', error);
    res.status(500).json({ error: 'Unable to load evidence.' });
  }
});

app.get('/api/activity', authenticate, async (req, res) => {
  try {
    const query = req.user.role === 'admin' ? {} : { userId: req.user.userId };
    const events = await auditLogs.find(query).sort({ createdAt: -1 }).limit(100).toArray();
    res.json(events.map(event => ({
      ...event,
      _id: undefined,
      time: timeLabel(event.createdAt),
      date: dateLabel(event.createdAt)
    })));
  } catch (error) {
    console.error('Failed to load activity:', error);
    res.status(500).json({ error: 'Unable to load the audit log.' });
  }
});

app.post('/api/evidence', authenticate, requireRole('investigator'), (req, res) => {
  let parser;
  try {
    parser = Busboy({
      headers: req.headers,
      limits: { fileSize: maxUploadBytes, files: 1, fields: 6, parts: 8, fieldSize: 10 * 1024 }
    });
  } catch {
    return res.status(400).json({ error: 'Expected a multipart evidence upload.' });
  }

  const fields = {};
  let fileCount = 0;
  let uploadTask;
  let fileId;
  let uploadedFilename;
  let uploadedMimeType;
  let uploadError;
  let recordSaved = false;

  const setUploadError = (message, statusCode = 400) => {
    uploadError ||= Object.assign(new Error(message), { statusCode });
  };

  parser.on('field', (name, value, info) => {
    if (!['title', 'type', 'description', 'caseId', 'category', 'collectionDate'].includes(name)) {
      setUploadError('Unexpected upload field.');
    } else if (fields[name] !== undefined) {
      setUploadError(`The ${name} field may only be supplied once.`);
    } else if (info.valueTruncated) {
      setUploadError(`The ${name} field is too long.`);
    } else {
      fields[name] = value;
    }
  });

  parser.on('file', (name, stream, info) => {
    fileCount += 1;
    if (name !== 'file' || fileCount > 1) {
      stream.resume();
      setUploadError('Upload exactly one file using the file field.');
      return;
    }

    const originalName = basename(info.filename || 'evidence-file')
      .replace(/[\\/\0-\x1f\x7f]/g, '_') || 'evidence-file';
    if (originalName.length > 200) {
      stream.resume();
      setUploadError('File name must be 200 characters or fewer.');
      return;
    }
    uploadedFilename = originalName;
    uploadedMimeType = info.mimeType || 'application/octet-stream';
    fileId = new ObjectId();
    const hash = createHash('sha256');
    let sizeBytes = 0;
    const hashStream = new Transform({
      transform(chunk, _encoding, callback) {
        sizeBytes += chunk.length;
        hash.update(chunk);
        callback(null, chunk);
      }
    });
    const gridStream = files.openUploadStreamWithId(fileId, originalName, {
      contentType: 'application/octet-stream',
      metadata: { originalName, declaredContentType: info.mimeType || 'application/octet-stream' }
    });
    stream.on('limit', () => setUploadError(`File exceeds the ${formatSize(maxUploadBytes)} upload limit.`, 413));
    uploadTask = pipeline(stream, hashStream, gridStream).then(() => ({
      fileId,
      sizeBytes,
      hash: formatHash(hash.digest('hex'))
    }));
  });

  parser.on('filesLimit', () => setUploadError('Upload exactly one file.'));
  parser.on('fieldsLimit', () => setUploadError('Too many form fields.'));
  parser.on('partsLimit', () => setUploadError('Upload contains too many parts.'));
  parser.on('error', () => setUploadError('Invalid multipart upload.'));

  parser.on('close', async () => {
    try {
      const upload = uploadTask ? await uploadTask : null;
      if (uploadError) throw uploadError;
      if (fileCount !== 1 || !upload) {
        throw Object.assign(new Error('Choose a file to upload.'), { statusCode: 400 });
      }
      if (typeof fields.caseId !== 'string' || !fields.caseId.trim()) {
        throw Object.assign(new Error('Choose an open case before uploading evidence.'), { statusCode: 400 });
      }
      if (typeof fields.title !== 'string' || !fields.title.trim() || fields.title.trim().length > 200) {
        throw Object.assign(new Error('Evidence name is required and must be 200 characters or fewer.'), { statusCode: 400 });
      }
      if (typeof fields.type !== 'string' || !fields.type.trim() || fields.type.trim().length > 64) {
        throw Object.assign(new Error('Evidence type is required and must be 64 characters or fewer.'), { statusCode: 400 });
      }
      if (typeof fields.description === 'string' && fields.description.length > 2000) {
        throw Object.assign(new Error('Collection notes must be 2,000 characters or fewer.'), { statusCode: 400 });
      }
      if (typeof fields.category === 'string' && fields.category.length > 64) {
        throw Object.assign(new Error('Evidence category must be 64 characters or fewer.'), { statusCode: 400 });
      }
      const caseRecord = await cases.findOne({
        id: fields.caseId.trim(),
        ownerId: req.user.userId,
        status: 'Open'
      });
      if (!caseRecord) {
        throw Object.assign(new Error('The selected case was not found or is closed.'), { statusCode: 404 });
      }

      const now = new Date();
      const collectionDate = fields.collectionDate ? new Date(fields.collectionDate) : now;
      if (Number.isNaN(collectionDate.getTime())) {
        throw Object.assign(new Error('Enter a valid collection date.'), { statusCode: 400 });
      }
      const id = `FC-${now.getFullYear()}-${randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`;
      const record = {
        id,
        title: fields.title.trim(),
        type: fields.type.trim(),
        category: fields.category?.trim() || fields.type.trim(),
        caseId: caseRecord.id,
        caseName: caseRecord.name,
        collectionDate,
        file: uploadedFilename,
        mimeType: uploadedMimeType,
        sizeBytes: upload.sizeBytes,
        hash: upload.hash.replaceAll(' ', ''),
        fileId: upload.fileId,
        date: dateLabel(now),
        time: timeLabel(now),
        reviewStatus: 'Pending',
        integrityStatus: 'Not Verified',
        blockchainStatus: 'Pending',
        investigator: req.user.username,
        uploaderId: req.user.userId,
        initials: initialsFor(req.user.username),
        color: 'mint',
        location: 'ForenChain · MongoDB evidence store',
        description: typeof fields.description === 'string' && fields.description.trim()
          ? fields.description.trim()
          : 'Digital evidence submitted for administrator review.',
        createdAt: now,
        verifiedAt: null,
        verifiedBy: null,
        events: [{
          action: 'Evidence uploaded',
          person: req.user.username,
          initials: initialsFor(req.user.username),
          kind: 'add',
          createdAt: now
        }]
      };

      await evidence.insertOne(record);
      recordSaved = true;
      await audit('Evidence uploaded', record.title, record.id, req.user, 'add', { caseId: record.caseId });
      const registered = await registerOnChain(record, req.user);
      res.status(201).json(toClientRecord(registered));
    } catch (error) {
      if (fileId && !recordSaved) {
        try {
          await files.delete(fileId);
        } catch (cleanupError) {
          console.error('Failed to remove incomplete GridFS upload:', cleanupError);
        }
      }
      if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
      console.error('Failed to store evidence:', error);
      res.status(500).json({ error: 'Unable to store this evidence file and its metadata.' });
    }
  });

  req.pipe(parser);
});

app.post('/api/evidence/:id/review', authenticate, requireRole('admin'), async (req, res) => {
  const { status, notes } = req.body || {};
  const allowed = ['Approved', 'Rejected', 'Additional Information Required'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Choose a valid review decision.' });
  if (typeof notes !== 'undefined' && (typeof notes !== 'string' || notes.length > 2000)) {
    return res.status(400).json({ error: 'Review notes must be 2,000 characters or fewer.' });
  }
  if (status !== 'Approved' && !notes?.trim()) {
    return res.status(400).json({ error: 'Add a reason for rejection or the information requested.' });
  }
  try {
    const record = await evidence.findOne({ id: req.params.id });
    if (!record) return res.status(404).json({ error: 'Evidence record not found.' });
    await evidence.updateOne({ _id: record._id }, {
      $set: { reviewStatus: status, reviewNote: notes?.trim() || '', reviewedBy: req.user.username, reviewedAt: new Date() }
    });
    await evidenceEvent(record.id, `Evidence review: ${status}`, req.user, 'review', { item: record.title, notes: notes?.trim() || '' });
    res.json(toClientRecord(await evidence.findOne({ _id: record._id })));
  } catch (error) {
    console.error('Failed to review evidence:', error);
    res.status(500).json({ error: 'Unable to save the evidence review.' });
  }
});

app.post('/api/evidence/:id/information', authenticate, requireRole('investigator'), async (req, res) => {
  const { response } = req.body || {};
  if (typeof response !== 'string' || !response.trim() || response.trim().length > 2000) {
    return res.status(400).json({ error: 'Additional information is required and must be 2,000 characters or fewer.' });
  }
  try {
    const record = await evidence.findOne({ id: req.params.id, uploaderId: req.user.userId });
    if (!record) return res.status(404).json({ error: 'Evidence record not found.' });
    if (record.reviewStatus !== 'Additional Information Required') {
      return res.status(409).json({ error: 'This evidence is not waiting for additional information.' });
    }
    await evidence.updateOne({ _id: record._id }, {
      $set: { reviewStatus: 'Pending', informationResponse: response.trim(), informationRespondedAt: new Date() }
    });
    await evidenceEvent(record.id, 'Additional information submitted', req.user, 'add', { item: record.title });
    res.json(toClientRecord(await evidence.findOne({ _id: record._id })));
  } catch (error) {
    console.error('Failed to save additional information:', error);
    res.status(500).json({ error: 'Unable to save the additional information.' });
  }
});

app.get('/api/blockchain', authenticate, requireRole('admin'), async (_req, res) => {
  try {
    const records = await evidence.find({}, {
      projection: { id: 1, title: 1, caseId: 1, blockchainStatus: 1, blockchainTxHash: 1, contractAddress: 1, blockNumber: 1, blockchainRegisteredAt: 1 }
    }).sort({ createdAt: -1 }).toArray();
    const chain = await settings.findOne({ _id: 'local-chain' });
    res.json({ available: Boolean(blockchain), chainId: chain?.chainId || 31337, contractAddress: chain?.contractAddress || null, records });
  } catch (error) {
    console.error('Failed to load blockchain records:', error);
    res.status(500).json({ error: 'Unable to load blockchain records.' });
  }
});

app.post('/api/evidence/:id/blockchain/register', authenticate, requireRole('admin'), async (req, res) => {
  try {
    const record = await evidence.findOne({ id: req.params.id });
    if (!record) return res.status(404).json({ error: 'Evidence record not found.' });
    const updated = await registerOnChain(record, req.user);
    if (updated.blockchainStatus !== 'Registered') {
      return res.status(503).json({ error: updated.blockchainError || 'Blockchain registration failed.' });
    }
    res.json(toClientRecord(updated));
  } catch (error) {
    console.error('Failed to retry blockchain registration:', error);
    res.status(500).json({ error: 'Unable to register this evidence hash on the local chain.' });
  }
});

app.get('/api/evidence/:id/file', authenticate, async (req, res) => {
  try {
    const record = await evidence.findOne({ id: req.params.id });
    if (!record?.fileId) return res.status(404).json({ error: 'Stored evidence file not found.' });
    if (!await hasEvidenceAccess(record, req.user)) return res.status(403).json({ error: 'You do not have access to this evidence file.' });

    const safeName = record.file.replace(/["\\\r\n]/g, '_');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(record.file)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    await pipeline(files.openDownloadStream(record.fileId), res);
  } catch (error) {
    if (!res.headersSent) {
      console.error('Failed to download evidence file:', error);
      res.status(500).json({ error: 'Unable to download this evidence file.' });
    } else {
      res.destroy(error);
    }
  }
});

app.get('/api/evidence/:id/preview', authenticate, async (req, res) => {
  try {
    const record = await evidence.findOne({ id: req.params.id });
    if (!record?.fileId) return res.status(404).json({ error: 'Stored evidence file not found.' });
    if (!await hasEvidenceAccess(record, req.user)) return res.status(403).json({ error: 'You do not have access to this evidence file.' });
    const supportedTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'application/pdf']);
    if (!supportedTypes.has(record.mimeType)) return res.status(415).json({ error: 'Preview is not available for this file type.' });

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', record.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${record.file.replace(/["\\\r\n]/g, '_')}"`);
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    await pipeline(files.openDownloadStream(record.fileId), res);
  } catch (error) {
    if (!res.headersSent) {
      console.error('Failed to preview evidence file:', error);
      res.status(500).json({ error: 'Unable to preview this evidence file.' });
    } else {
      res.destroy(error);
    }
  }
});

app.post('/api/evidence/:id/verify', authenticate, async (req, res) => {
  try {
    const record = await evidence.findOne({ id: req.params.id });
    if (!record) return res.status(404).json({ error: 'Evidence record not found.' });
    if (!await hasEvidenceAccess(record, req.user)) return res.status(403).json({ error: 'You do not have access to this evidence.' });
    if (!record.fileId) return res.status(409).json({ error: 'This record has no stored file to verify.' });

    const hash = createHash('sha256');
    for await (const chunk of files.openDownloadStream(record.fileId)) hash.update(chunk);
    const actualHash = hash.digest('hex');
    const chain = await ensureBlockchain();
    const registeredHash = await getRegisteredHash(chain, record.id);
    if (!registeredHash) return res.status(409).json({ error: 'The evidence hash is not registered on the local blockchain yet.' });
    const matches = actualHash === normalizeHash(record.hash).slice(2) && `0x${actualHash}` === registeredHash;
    const now = new Date();
    const integrityStatus = matches ? 'Verified' : 'Verification Failed';
    await evidence.updateOne(
      { _id: record._id },
      {
        $set: { integrityStatus, verifiedAt: now, verifiedBy: req.user.username }
      }
    );
    await evidenceEvent(record.id, matches ? 'Evidence integrity verified' : 'Evidence integrity check failed', req.user, matches ? 'check' : 'review', { item: record.title });
    const updated = await evidence.findOne({ _id: record._id });
    const response = { record: toClientRecord(updated), matches };
    res.json(response);
  } catch (error) {
    console.error('Failed to verify evidence integrity:', error);
    res.status(500).json({ error: 'Unable to verify evidence integrity against the local blockchain.' });
  }
});

app.post('/api/evidence/:id/verify-file', authenticate, async (req, res) => {
  try {
    const record = await evidence.findOne({ id: req.params.id });
    if (!record) return res.status(404).json({ error: 'Evidence record not found.' });
    if (!await hasEvidenceAccess(record, req.user)) return res.status(403).json({ error: 'You do not have access to this evidence.' });
    const actualHash = await hashIncomingFile(req);
    const chain = await ensureBlockchain();
    const registeredHash = await getRegisteredHash(chain, record.id);
    if (!registeredHash) return res.status(409).json({ error: 'The evidence hash is not registered on the local blockchain yet.' });
    const matches = actualHash === normalizeHash(record.hash).slice(2) && `0x${actualHash}` === registeredHash;
    const now = new Date();
    await evidence.updateOne({ _id: record._id }, {
      $set: { integrityStatus: matches ? 'Verified' : 'Verification Failed', verifiedAt: now, verifiedBy: req.user.username }
    });
    await evidenceEvent(record.id, matches ? 'Submitted file integrity verified' : 'Submitted file integrity check failed', req.user, matches ? 'check' : 'review', { item: record.title });
    res.json({ record: toClientRecord(await evidence.findOne({ _id: record._id })), matches, fileHash: formatHash(actualHash) });
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    console.error('Failed to verify submitted evidence file:', error);
    res.status(500).json({ error: 'Unable to verify the submitted file against the local blockchain.' });
  }
});

async function reconcileLocalChain() {
  try {
    const chain = await ensureBlockchain();
    const systemUser = { username: 'ForenChain System', role: 'system' };
    for await (const record of evidence.find({})) {
      const currentHash = await getRegisteredHash(chain, record.id);
      if (currentHash === normalizeHash(record.hash)) {
        await evidence.updateOne({ _id: record._id }, {
          $set: { blockchainStatus: 'Registered', contractAddress: chain.address, blockchainError: null }
        });
      } else {
        await registerOnChain(record, systemUser);
      }
    }
  } catch (error) {
    console.error('Local blockchain is unavailable; evidence records will show registration failures until it is restored:', error.message);
  }
}

await reconcileLocalChain();
app.listen(port, () => console.log(`ForenChain API listening on http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await client.close();
    process.exit(0);
  });
}
