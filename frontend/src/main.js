import { evidenceRecords, activityRecords } from './data/evidence.js';
import { icon } from './components/icons.js';
import './styles/main.css';
import './styles/login.css';
import './styles/workflow.css';
import './styles/water-theme.css';

const state = {
  authenticated: false,
  user: null,
  authMode: 'login',
  loginError: '',
  loginChallenge: '',
  page: 'overview',
  accountSection: 'personal',
  account: null,
  accountSessions: [],
  loginHistory: [],
  totpSetup: null,
  recoveryCodes: [],
  query: '',
  filter: 'All evidence',
  selected: null,
  modal: '',
  cases: [],
  users: [],
  blockchain: null,
  verifyResult: null,
  toast: '',
  mobileNav: false
};
const app = document.querySelector('#app');
const initialsFor = (name = '') => name.split(/[\s@._-]+/).filter(Boolean).map(part => part[0]).slice(0, 2).join('').toUpperCase();
const esc = (value = '') => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isAdmin = () => state.user?.role === 'admin';
const isDarkTheme = theme => theme === 'dark' || (theme === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
const statusClass = value => ['Approved', 'Verified', 'Registered', 'Open', 'Active', 'Connected'].includes(value) ? 'positive'
  : ['Rejected', 'Verification Failed', 'Failed', 'Closed', 'Disabled'].includes(value) ? 'negative' : 'pending';
const visibleEvidence = () => evidenceRecords.filter(row => {
  const search = `${row.title} ${row.id} ${row.file} ${row.type} ${row.caseId}`.toLowerCase();
  const filterMatch = state.filter === 'All evidence'
    || (state.filter === 'Pending review' ? row.reviewStatus === 'Pending' : row.reviewStatus === state.filter);
  return filterMatch && search.includes(state.query.toLowerCase());
});

function loginPage() {
  if (state.loginChallenge) {
    return `<main class="login-page"><section class="login-story"><a class="brand login-brand" href="#" aria-label="ForenChain"><span class="brand-mark">${icon('chain', 21)}</span><span><b>ForenChain</b><small>Evidence management</small></span></a><div class="login-message"><span class="eyebrow"><i></i> ACCOUNT SECURITY</span><h1>Verify your<br><em>sign-in.</em></h1><p>Enter the six-digit code from your authenticator app, or use one unused recovery code.</p></div><div class="login-story-foot">ForenChain <span>·</span> Two-factor authentication</div></section><section class="login-form-side"><form class="login-card" id="two-factor-form"><span class="login-icon">${icon('shield', 22)}</span><span class="eyebrow login-eyebrow">TWO-FACTOR AUTHENTICATION</span><h2>Confirm it's you</h2><p class="login-subtitle">Authenticator codes rotate every 30 seconds. Recovery codes can only be used once.</p><label class="form-label" for="login-2fa-code">AUTHENTICATOR OR RECOVERY CODE</label><input class="text-input" id="login-2fa-code" name="code" type="text" autocomplete="one-time-code" required>${state.loginError ? `<div class="login-error" role="alert">${esc(state.loginError)}</div>` : ''}<button class="button button-dark login-submit" type="submit">Verify & sign in ${icon('arrow', 16)}</button><button class="auth-switch" type="button" data-action="cancel-2fa">Back to sign in</button></form></section></main>`;
  }
  const registering = state.authMode === 'register';
  return `<main class="login-page"><section class="login-story"><a class="brand login-brand" href="#" aria-label="ForenChain"><span class="brand-mark">${icon('chain', 21)}</span><span><b>ForenChain</b><small>Evidence management</small></span></a><div class="login-message"><span class="eyebrow"><i></i> DIGITAL FORENSICS WORKSPACE</span><h1>Evidence you can trust.<br><em>Records you can trace.</em></h1><p>Manage investigation cases, protect evidence integrity, and keep an accountable review history.</p><div class="login-flow"><span>${icon('folder', 16)} Case</span><i></i><span>${icon('upload', 16)} Evidence</span><i></i><span>${icon('shield', 16)} Review</span></div></div><div class="login-story-foot">ForenChain <span>·</span> Case and evidence workspace</div></section><section class="login-form-side"><form class="login-card" id="auth-form"><span class="login-icon">${icon(registering ? 'user' : 'shield', 22)}</span><span class="eyebrow login-eyebrow">${registering ? 'INVESTIGATOR REGISTRATION' : 'SECURE WORKSPACE'}</span><h2>${registering ? 'Create investigator account' : 'Sign in to ForenChain'}</h2><p class="login-subtitle">${registering ? 'New accounts are assigned the Investigator role.' : 'Use your investigator account or the configured administrator credentials.'}</p>${registering ? `<label class="form-label" for="auth-username">USERNAME</label><input class="text-input" id="auth-username" name="username" type="text" autocomplete="username" required><label class="form-label" for="auth-email">EMAIL</label><input class="text-input" id="auth-email" name="email" type="email" maxlength="254" autocomplete="email" required>` : `<label class="form-label" for="auth-username">USERNAME OR EMAIL</label><input class="text-input" id="auth-username" name="username" type="text" autocomplete="username" required>`}<label class="form-label" for="auth-password">PASSWORD</label><input class="text-input" id="auth-password" name="password" type="password" autocomplete="${registering ? 'new-password' : 'current-password'}" required>${state.loginError ? `<div class="login-error" role="alert">${esc(state.loginError)}</div>` : ''}<button class="button button-dark login-submit" type="submit">${registering ? 'Create account' : 'Sign in'} ${icon('arrow', 16)}</button><button class="auth-switch" type="button" data-action="toggle-auth">${registering ? 'Already registered? Sign in' : 'New investigator? Create an account'}</button>${!registering ? `<div class="login-setup-note">${icon('info', 15)} The administrator account is configured locally with ADMIN_USERNAME and ADMIN_PASSWORD.</div>` : ''}</form></section></main>`;
}

function navigation() {
  const links = isAdmin()
    ? [
      ['Dashboard', 'grid', 'overview'], ['Manage users', 'user', 'users'],
      ['Manage cases', 'folder', 'cases'], ['Evidence review', 'file', 'evidence'],
      ['Blockchain records', 'link', 'blockchain'], ['Verification', 'shield', 'verify'],
      ['Audit logs', 'activity', 'custody'], ['Settings', 'settings', 'profile']
    ]
    : [
      ['Dashboard', 'grid', 'overview'], ['My cases', 'folder', 'cases'],
      ['My evidence', 'file', 'evidence'], ['Verify evidence', 'shield', 'verify'],
      ['Evidence history', 'activity', 'custody'], ['My profile', 'settings', 'profile']
    ];
  return links.map(([label, iconName, page]) => `<button class="nav-item ${state.page === page ? 'active' : ''}" data-page="${page}">${icon(iconName, 18)}<span>${label}</span>${page === 'evidence' && isAdmin() ? `<em>${evidenceRecords.filter(row => row.reviewStatus === 'Pending').length}</em>` : ''}</button>`).join('');
}

function sidebar() {
  const role = isAdmin() ? 'Administrator' : 'Investigator';
  return `<aside class="sidebar ${state.mobileNav ? 'is-open' : ''}"><a class="brand" href="#overview"><span class="brand-mark">${icon('chain', 21)}</span><span><b>ForenChain</b><small>Evidence management</small></span></a><div class="workspace"><span class="workspace-mark">FC</span><span><b>Forensics workspace</b><small>${role} access</small></span></div><div class="nav-caption">WORKSPACE</div><nav class="nav-list">${navigation()}</nav>${!isAdmin() ? `<button class="nav-item upload-nav" data-action="open-upload">${icon('upload', 18)}<span>Upload evidence</span></button>` : ''}<div class="sidebar-bottom"><div class="network-card"><div class="network-top"><span class="pulse"></span><b>${role}</b><span class="network-status">${isAdmin() ? 'ADMIN' : 'USER'}</span></div><p>Evidence files are stored in MongoDB GridFS.</p><div class="network-block">${icon('link', 14)} <span>Local chain</span><b>${state.blockchain?.available ? 'Connected' : 'Unavailable'}</b></div></div><button class="profile" data-page="profile" aria-label="Open account profile"><span class="avatar avatar-user">${esc(initialsFor(state.user?.username))}</span><span><b>${esc(state.user?.username)}</b><small>${role}</small></span>${icon('chevron', 16)}</button><button class="signout-button" data-action="logout">${icon('close', 14)} Sign out</button></div></aside>`;
}

function topbar() {
  const titles = {
    overview: ['Dashboard', 'A clear view of cases, evidence, and activity.'],
    cases: [isAdmin() ? 'Manage cases' : 'My cases', 'Investigation cases and their evidence records.'],
    evidence: [isAdmin() ? 'Evidence review' : 'My evidence', 'Review status, integrity status, and blockchain status are tracked separately.'],
    users: ['Manage users', 'Control investigator account access.'],
    blockchain: ['Blockchain records', 'On-chain hashes and transaction references on the local development chain.'],
    verify: ['Verify evidence', 'Compare a supplied file with its registered blockchain fingerprint.'],
    custody: [isAdmin() ? 'Audit logs' : 'Evidence history', 'A traceable history of evidence and review actions.'],
    profile: ['My account', 'Personal details, professional profile, and account settings.']
  };
  const [title, subtitle] = titles[state.page] || titles.overview;
  const theme = state.account?.preferences?.theme || 'dark';
  const isDark = isDarkTheme(theme);
  const nextMode = isDark ? 'day' : 'night';
  return `<header class="topbar"><button class="mobile-menu icon-button" data-action="mobile-menu">${icon('menu')}</button><div class="page-heading"><div class="breadcrumbs">WORKSPACE <span>/</span> <b>${esc(title.toUpperCase())}</b></div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="top-actions"><label class="search-box">${icon('search', 17)}<input id="global-search" type="search" placeholder="Search evidence..." value="${esc(state.query)}"><kbd>⌘ K</kbd></label><button class="icon-button theme-toggle" type="button" data-action="toggle-theme" aria-label="Switch to ${nextMode} mode" title="Switch to ${nextMode} mode">${icon(isDark ? 'sun' : 'moon', 17)}</button><span class="top-divider"></span><button class="top-user" data-page="profile" aria-label="Open account profile"><span class="avatar avatar-user">${esc(initialsFor(state.user?.username))}</span><span><b>${esc(state.user?.username)}</b><small>${isAdmin() ? 'Administrator' : 'Investigator'}</small></span></button></div></header>`;
}

function statCard(label, value, note, iconName, tone) {
  return `<article class="stat-card"><div class="stat-top"><span>${esc(label)}</span><span class="stat-icon ${tone}">${icon(iconName, 18)}</span></div><div class="stat-value">${esc(value)}</div><div class="stat-note">${esc(note)}</div></article>`;
}

function statusPill(value) {
  return `<span class="workflow-status ${statusClass(value)}"><i></i>${esc(value || 'Pending')}</span>`;
}

function evidenceTable(rows) {
  if (!rows.length) return `<div class="empty-state"><span class="empty-icon">${icon('search', 23)}</span><b>No evidence found</b><p>${isAdmin() ? 'New investigator uploads will appear here for review.' : 'Create a case and upload its first evidence file.'}</p></div>`;
  return `<div class="table-wrap"><table><thead><tr><th>EVIDENCE</th><th>CASE</th><th>REVIEW</th><th>INTEGRITY</th><th>BLOCKCHAIN</th><th>ADDED</th></tr></thead><tbody>${rows.map(row => `<tr data-evidence="${esc(row.id)}" tabindex="0" class="evidence-row"><td><div class="evidence-name"><b>${esc(row.title)}</b><small>${esc(row.id)} · ${esc(row.file)}</small></div></td><td><span class="type-pill">${esc(row.caseId || 'Legacy record')}</span></td><td>${statusPill(row.reviewStatus)}</td><td>${statusPill(row.integrityStatus)}</td><td>${statusPill(row.blockchainStatus)}</td><td><span class="date-cell">${esc(row.date)}</span></td></tr>`).join('')}</tbody></table></div>`;
}

function evidenceCard(limit = null) {
  let rows = visibleEvidence();
  if (limit) rows = rows.slice(0, limit);
  const filters = ['All evidence', 'Pending review', 'Approved', 'Rejected', 'Additional Information Required'];
  return `<section class="panel evidence-panel"><div class="panel-heading"><div><h2>${state.page === 'overview' ? 'Recent evidence' : isAdmin() ? 'Evidence review queue' : 'My evidence'}</h2><p>Every record has independent review, integrity, and blockchain statuses.</p></div><div class="panel-controls"><label class="filter-select">${icon('filter', 15)}<select id="status-filter" aria-label="Filter evidence">${filters.map(value => `<option ${state.filter === value ? 'selected' : ''}>${value}</option>`).join('')}</select>${icon('chevrondown', 14)}</label>${state.page === 'overview' ? `<button class="text-link" data-page="evidence">View all ${icon('arrow', 15)}</button>` : ''}</div></div>${evidenceTable(rows)}<div class="table-footer"><span>${rows.length} evidence record${rows.length === 1 ? '' : 's'}</span></div></section>`;
}

function activityPanel() {
  return `<section class="panel activity-panel"><div class="panel-heading"><div><h2>Recent activity</h2><p>Persistent case, evidence, and review events.</p></div></div><div class="activity-list">${activityRecords.length ? activityRecords.slice(0, 5).map(item => `<div class="activity-item"><span class="activity-marker ${esc(item.kind || 'add')}">${icon(item.kind === 'review' ? 'shield' : item.kind === 'check' ? 'check' : item.kind === 'transfer' ? 'link' : 'plus', 14)}</span><div class="activity-copy"><b>${esc(item.action)}</b><span>${esc(item.item)}</span><small>${esc(item.id)}</small><div class="activity-by">${esc(item.person)}</div></div><time>${esc(item.time)}<small>${esc(item.date)}</small></time></div>`).join('') : '<div class="empty-state"><b>No audit activity yet</b><p>Case and evidence actions will appear here.</p></div>'}</div><button class="activity-all" data-page="custody">View audit log ${icon('arrow', 14)}</button></section>`;
}

function overview() {
  const pending = evidenceRecords.filter(row => row.reviewStatus === 'Pending').length;
  const approved = evidenceRecords.filter(row => row.reviewStatus === 'Approved').length;
  const failed = evidenceRecords.filter(row => row.integrityStatus === 'Verification Failed').length;
  const cards = isAdmin()
    ? `${statCard('Total users', String(state.users.length), 'Investigator accounts', 'user', 'green')}${statCard('Total cases', String(state.cases.length), 'All investigations', 'folder', 'blue')}${statCard('Total evidence', String(evidenceRecords.length), `${approved} approved`, 'file', 'violet')}${statCard('Pending review', String(pending), `${failed} integrity failures`, 'clock', 'orange')}`
    : `${statCard('My cases', String(state.cases.length), 'Investigation cases', 'folder', 'green')}${statCard('My evidence', String(evidenceRecords.length), 'Case-linked records', 'file', 'blue')}${statCard('Approved', String(approved), 'Admin review decisions', 'shield', 'violet')}${statCard('Pending review', String(pending), 'Awaiting admin action', 'clock', 'orange')}`;
  return `<section class="welcome-banner"><div class="welcome-content"><span class="eyebrow"><i></i> ${isAdmin() ? 'ADMINISTRATOR' : 'INVESTIGATOR'} WORKSPACE</span><h2>Welcome, ${esc(state.user?.username)} <span>✳</span></h2><p>${isAdmin() ? 'Review submissions, manage cases, and monitor system integrity.' : 'Create a case, upload its evidence, and track every review decision.'}</p><div class="welcome-actions">${isAdmin() ? `<button class="button button-light" data-page="evidence">${icon('file', 16)} Review evidence</button><button class="button button-outline" data-page="users">${icon('user', 16)} Manage users</button>` : `<button class="button button-light" data-page="cases">${icon('folder', 16)} My cases</button><button class="button button-outline" data-action="open-upload">${icon('upload', 16)} Upload evidence</button>`}</div></div><div class="banner-art" aria-hidden="true"><div class="art-orbit orbit-one"></div><div class="art-orbit orbit-two"></div><div class="art-center">${icon('shield', 48)}</div><span class="art-node node-one">${icon('file', 16)}</span><span class="art-node node-two">${icon('check', 16)}</span><span class="art-node node-three">${icon('link', 16)}</span><div class="art-label label-one">SHA-256</div><div class="art-label label-two">Local chain</div></div></section><div class="stats-grid">${cards}</div><section class="workflow-note"><div><b>Evidence lifecycle</b><span>Review is not integrity</span></div><p><strong>Case</strong> <i>→</i> <strong>Upload</strong> <i>→</i> <strong>SHA-256</strong> <i>→</i> <strong>Local chain</strong> <i>→</i> <strong>Admin review</strong> <i>→</i> <strong>Integrity verification</strong></p></section><div class="content-grid">${evidenceCard(5)}${activityPanel()}</div><div class="ledger-note"><span>${icon('shield', 15)}</span><p><b>Separate safeguards.</b> Admin approval records a review decision; only a hash match against the on-chain fingerprint marks integrity as verified.</p><span class="note-tag">AUDITABLE</span></div>`;
}

function casesPage() {
  const investigatorForm = !isAdmin() ? `<section class="panel case-create"><div class="panel-heading"><div><h2>Create investigation case</h2><p>Evidence uploads must be attached to an open case.</p></div></div><form id="case-form" class="workflow-form"><label class="form-label" for="case-name">CASE NAME</label><input class="text-input" id="case-name" name="name" maxlength="160" placeholder="e.g. Digital Fraud Investigation" required><label class="form-label" for="case-description">DESCRIPTION</label><textarea class="text-input" id="case-description" name="description" rows="3" maxlength="2000" placeholder="Describe the investigation." required></textarea><button class="button button-dark" type="submit">${icon('plus', 15)} Create case</button></form></section>` : '';
  return `${investigatorForm}<section class="panel cases-panel"><div class="panel-heading"><div><h2>${isAdmin() ? 'All investigation cases' : 'My investigation cases'}</h2><p>Cases are owned by their creating investigator.</p></div></div><div class="case-list">${state.cases.length ? state.cases.map(record => {
    const count = evidenceRecords.filter(row => row.caseId === record.id).length;
    return `<article class="case-row"><span class="intro-icon">${icon('folder', 18)}</span><div class="case-copy"><b>${esc(record.name)}</b><small>${esc(record.id)} · Created by ${esc(record.createdBy)}</small><p>${esc(record.description || 'No description provided.')}</p></div><span class="case-count">${count} evidence</span>${statusPill(record.status)}${isAdmin() ? `<button class="button button-secondary" data-action="case-status" data-id="${esc(record.id)}" data-status="${record.status === 'Open' ? 'Closed' : 'Open'}">${record.status === 'Open' ? 'Close case' : 'Reopen'}</button>` : ''}</article>`;
  }).join('') : '<div class="empty-state"><b>No cases yet</b><p>Create an investigation case before uploading evidence.</p></div>'}</div></section>`;
}

function usersPage() {
  return `<section class="panel users-panel"><div class="panel-heading"><div><h2>Investigator accounts</h2><p>Self-registered accounts receive the Investigator role only.</p></div></div><div class="table-wrap"><table><thead><tr><th>INVESTIGATOR</th><th>EMAIL</th><th>JOINED</th><th>ACCESS</th><th></th></tr></thead><tbody>${state.users.length ? state.users.map(user => `<tr><td><b>${esc(user.username)}</b></td><td>${esc(user.email)}</td><td>${esc(new Date(user.createdAt).toLocaleDateString())}</td><td>${statusPill(user.active ? 'Active' : 'Disabled')}</td><td><button class="button button-secondary" data-action="user-toggle" data-id="${esc(user.id)}" data-active="${!user.active}">${user.active ? 'Disable' : 'Enable'}</button></td></tr>`).join('') : '<tr><td colspan="5"><div class="empty-state"><b>No investigator accounts</b></div></td></tr>'}</tbody></table></div></section>`;
}

function blockchainPage() {
  const chain = state.blockchain;
  const records = chain?.records || [];
  return `<section class="page-intro-card"><span class="intro-icon">${icon('link', 21)}</span><div><h2>Local development chain</h2><p>Chain ID ${esc(chain?.chainId || '31337')} · Contract ${esc(chain?.contractAddress || 'Not deployed')}</p></div>${statusPill(chain?.available ? 'Connected' : 'Failed')}</section><section class="panel blockchain-panel"><div class="panel-heading"><div><h2>Evidence hash registrations</h2><p>Only evidence IDs and SHA-256 fingerprints are written on-chain.</p></div></div><div class="blockchain-list">${records.length ? records.map(record => `<article class="blockchain-row"><div><b>${esc(record.title)}</b><small>${esc(record.id)} · ${esc(record.caseId || 'Legacy record')}</small>${record.blockchainTxHash ? `<code>${esc(record.blockchainTxHash)}</code>` : ''}</div>${statusPill(record.blockchainStatus || 'Pending')}${record.blockchainStatus !== 'Registered' ? `<button class="button button-secondary" data-action="retry-chain" data-id="${esc(record.id)}">Retry registration</button>` : ''}</article>`).join('') : '<div class="empty-state"><b>No blockchain records yet</b><p>New uploads register their SHA-256 hash on the local chain.</p></div>'}</div></section>`;
}

function custodyPage() {
  return `<section class="panel timeline-panel"><div class="panel-heading"><div><h2>${isAdmin() ? 'System audit log' : 'My evidence history'}</h2><p>Actions are stored in MongoDB with timestamps and responsible users.</p></div><span class="ledger-live"><i></i> MongoDB</span></div><div class="timeline">${activityRecords.length ? activityRecords.map((item, index) => `<article class="timeline-item"><div class="timeline-rail"><span class="timeline-dot ${esc(item.kind || 'add')}">${icon(item.kind === 'review' ? 'shield' : item.kind === 'check' ? 'check' : item.kind === 'transfer' ? 'link' : 'plus', 13)}</span>${index < activityRecords.length - 1 ? '<i></i>' : ''}</div><div class="timeline-body"><div class="timeline-meta"><b>${esc(item.action)}</b><time>${esc(item.date)} · ${esc(item.time)}</time></div><p><b>${esc(item.item)}</b><span class="muted"> · ${esc(item.id)}</span></p><div class="timeline-person">${esc(item.person)} ${item.caseId ? `<span class="muted">· ${esc(item.caseId)}</span>` : ''}</div></div></article>`).join('') : '<div class="empty-state"><b>No activity yet</b><p>Case and evidence events will be recorded here.</p></div>'}</div></section>`;
}

function verifyPage() {
  const options = evidenceRecords.map(row => `<option value="${esc(row.id)}">${esc(row.id)} · ${esc(row.title)}</option>`).join('');
  const resultView = state.verifyResult ? `<div class="verify-result ${state.verifyResult.matches ? 'match' : 'mismatch'}"><span class="result-icon">${icon(state.verifyResult.matches ? 'check' : 'close', 19)}</span><div><b>${state.verifyResult.matches ? 'Integrity verified' : 'Integrity check failed'}</b><p>${state.verifyResult.matches ? 'The submitted file matches the on-chain SHA-256 fingerprint.' : 'The submitted file does not match the registered fingerprint.'}</p><code>${esc(state.verifyResult.fileHash)}</code></div></div>` : '';
  return `<section class="verify-layout"><div class="panel verify-panel"><div class="panel-heading"><div><h2>Verify a file against the blockchain</h2><p>The API hashes the submitted file and compares it with the registered fingerprint.</p></div></div><label class="form-label" for="verify-select">SELECT EVIDENCE</label><div class="select-wrap"><select id="verify-select">${options || '<option value="">No evidence records available</option>'}</select>${icon('chevrondown', 16)}</div><label class="form-label file-label">FILE TO VERIFY</label><label class="drop-zone" for="verify-file"><span class="drop-icon">${icon('upload', 20)}</span><b>Choose a file to verify</b><small>The file is hashed server-side and is not stored.</small><input type="file" id="verify-file"></label><div class="verify-file-name" id="verify-file-name"></div><button class="button button-dark verify-button" data-action="verify-file">${icon('shield', 16)} Calculate & compare SHA-256</button><div id="verify-result">${resultView}</div><div class="privacy-note">${icon('shield', 14)} The file is streamed for verification and not retained.</div></div><aside class="verify-aside"><div class="verify-aside-icon">${icon('shield', 23)}</div><h3>Independent statuses</h3><p>An admin review decision does not prove a file is authentic. Integrity is verified only when its SHA-256 matches the local blockchain record.</p><div class="hash-example"><span>REGISTERED FINGERPRINT</span><code id="current-hash">${esc(evidenceRecords[0]?.hash || 'Select an evidence record')}</code></div></aside></section>`;
}

function accountField(label, value, iconName = 'user') {
  return `<div class="account-field"><span class="account-field-icon">${icon(iconName, 16)}</span><div><small>${esc(label)}</small><b>${esc(value || 'Not provided')}</b></div></div>`;
}

function accountInput(label, name, value = '', type = 'text', options = {}) {
  const { maxLength = 120, required = false, autoComplete = 'off', disabled = false } = options;
  return `<label class="account-input"><span>${esc(label)}</span><input id="account-${name}" name="${name}" type="${type}" value="${esc(value ?? '')}" ${type !== 'password' && maxLength ? `maxlength="${maxLength}"` : ''} autocomplete="${autoComplete}" ${required ? 'required' : ''} ${disabled ? 'disabled' : ''}></label>`;
}

function accountSuggestion(text) {
  return `<aside class="account-suggestion">${icon('info', 15)}<div><b>Suggestion</b><p>${esc(text)}</p></div></aside>`;
}

function accountSectionHeading(name, title, description) {
  return `<div class="account-section-heading"><span class="account-kicker">${esc(name)}</span><h2>${esc(title)}</h2><p>${esc(description)}</p></div>`;
}

function accountActivityList(items, emptyText) {
  if (!items.length) return `<div class="account-empty">${icon('activity', 22)}<b>No records yet</b><p>${esc(emptyText)}</p></div>`;
  return `<div class="account-activity-list">${items.map(item => `<article class="account-activity-item"><span class="account-activity-icon">${icon(item.kind === 'review' ? 'shield' : item.kind === 'transfer' ? 'link' : item.kind === 'check' ? 'check' : 'activity', 15)}</span><div><b>${esc(item.title || item.action)}</b><small>${esc(item.detail || item.item || '')}</small><small>${esc(item.userAgent || item.person || '')} · ${esc(item.date || new Date(item.createdAt).toLocaleDateString())}${item.time ? ` ${esc(item.time)}` : ''}</small></div></article>`).join('')}</div>`;
}

function personalSection() {
  const account = state.account || {};
  const user = account.user || state.user || {};
  const profile = account.profile || {};
  const avatar = account.avatarUrl
    ? `<img class="account-avatar-image" src="${esc(account.avatarUrl)}" alt="Profile picture">`
    : `<span class="account-avatar">${esc(initialsFor(user.username))}</span>`;
  return `${accountSectionHeading('PERSONAL INFORMATION', 'Personal information', 'Keep your account identity and contact information current.')}<div class="account-avatar-card">${avatar}<div><b>Profile picture</b><small>JPEG, PNG, or WebP up to 2 MiB.</small></div><form id="avatar-form"><label class="account-file-button">${icon('upload', 14)} Choose image<input name="avatar" type="file" accept="image/jpeg,image/png,image/webp" required></label><button class="account-button account-button-secondary" type="submit">Upload</button></form></div><form id="account-personal-form" data-account-section="personal" class="account-edit-form"><div class="account-form-grid">${accountInput('Full name', 'fullName', profile.fullName, 'text', { maxLength: 120 })}${accountInput('Username', 'username', user.username, 'text', { maxLength: 0, required: true, disabled: user.role === 'admin' })}${accountInput('Email address', 'email', user.email, 'email', { maxLength: 254, required: true, disabled: user.role === 'admin' })}${accountInput('Phone number', 'phoneNumber', profile.phoneNumber, 'tel', { maxLength: 32 })}</div><div class="account-readonly-row">${accountField('User ID', user.userId || 'Environment-managed administrator', 'file')}</div><div class="account-form-bottom">${accountInput('Current password to save changes', 'currentPassword', '', 'password', { maxLength: 200, required: true, autoComplete: 'current-password' })}<button class="account-button" type="submit">Save personal information</button></div></form>${accountSuggestion('Use your legal name, a work email you control, and a reachable phone number.')}`;
}

function professionalSection() {
  const account = state.account || {};
  const user = account.user || state.user || {};
  const profile = account.profile || {};
  return `${accountSectionHeading('PROFESSIONAL PROFILE', 'Professional profile', 'Keep your investigator details accurate for case coordination.')}<div class="account-field-grid">${accountField('Account role', user.role === 'admin' ? 'Administrator' : 'Investigator', 'shield')}${accountField('Account verification', 'Not configured', 'check')}</div><form id="account-professional-form" data-account-section="professional" class="account-edit-form"><div class="account-form-grid">${accountInput('Organization', 'organization', profile.organization)}${accountInput('Department', 'department', profile.department)}${accountInput('Designation', 'designation', profile.designation)}${accountInput('Investigator ID', 'investigatorId', profile.investigatorId, 'text', { maxLength: 80 })}</div><div class="account-form-bottom">${accountInput('Current password to save changes', 'currentPassword', '', 'password', { maxLength: 200, required: true, autoComplete: 'current-password' })}<button class="account-button" type="submit">Save professional profile</button></div></form>${accountSuggestion('Use your official department and designation. Account role, User ID, and verification status are controlled by administrators and cannot be self-edited.')}`;
}

function totpSection() {
  const enabled = state.account?.security?.totpEnabled;
  if (enabled) {
    return `<article class="account-security-card"><span class="account-feature-icon">${icon('shield', 18)}</span><div><b>Authenticator app</b><small>Two-factor authentication is enabled. Keep recovery codes somewhere private.</small></div><span class="account-state account-state-active">Enabled</span><form id="totp-disable-form" class="account-inline-form">${accountInput('Current password', 'currentPassword', '', 'password', { required: true, maxLength: 200, autoComplete: 'current-password' })}${accountInput('Authenticator code', 'code', '', 'text', { required: true, maxLength: 6, autoComplete: 'one-time-code' })}<button class="account-button account-button-danger" type="submit">Disable 2FA</button></form></article>`;
  }
  if (state.totpSetup) {
    return `<article class="account-security-card account-totp-setup"><span class="account-feature-icon">${icon('shield', 18)}</span><div><b>Connect an authenticator app</b><small>Add this account manually using the key below, then enter the app's six-digit code.</small></div><code class="account-secret">${esc(state.totpSetup.secret)}</code><form id="totp-enable-form" class="account-inline-form">${accountInput('Six-digit authenticator code', 'code', '', 'text', { required: true, maxLength: 6, autoComplete: 'one-time-code' })}<button class="account-button" type="submit">Verify and enable</button></form></article>`;
  }
  return `<article class="account-security-card"><span class="account-feature-icon">${icon('shield', 18)}</span><div><b>Authenticator app</b><small>Use any TOTP-compatible authenticator app for a second sign-in factor.</small></div><span class="account-state">Not enabled</span><form id="totp-setup-form" class="account-inline-form">${accountInput('Current password', 'currentPassword', '', 'password', { required: true, maxLength: 200, autoComplete: 'current-password' })}<button class="account-button" type="submit">Set up 2FA</button></form></article>`;
}

function securitySection() {
  const user = state.account?.user || state.user || {};
  const passwordForm = user.role === 'investigator'
    ? `<form id="account-password-form" class="account-security-form"><h3>Change password</h3><div class="account-form-grid">${accountInput('Current password', 'currentPassword', '', 'password', { required: true, autoComplete: 'current-password' })}${accountInput('New password', 'newPassword', '', 'password', { required: true, autoComplete: 'new-password' })}${accountInput('Confirm new password', 'confirmPassword', '', 'password', { required: true, autoComplete: 'new-password' })}</div><button class="account-button" type="submit">Update password</button></form>`
    : `<div class="account-admin-note">${icon('info', 15)} Administrator password is managed through the local <code>ADMIN_PASSWORD</code> environment setting.</div>`;
  const sessions = state.accountSessions.map(session => ({
    title: session.current ? 'This device · current session' : session.userAgent,
    detail: `Last active ${session.lastSeenAt ? new Date(session.lastSeenAt).toLocaleString() : 'unknown'} · expires ${session.expiresAt ? new Date(session.expiresAt).toLocaleString() : 'unknown'}`,
    userAgent: session.current ? session.userAgent : 'Active session',
    kind: 'check',
    id: session.id,
    current: session.current
  }));
  const sessionCards = sessions.length ? `<div class="account-session-list">${sessions.map(session => `<article class="account-session-card"><span class="account-activity-icon">${icon('user', 15)}</span><div><b>${esc(session.title)}</b><small>${esc(session.detail)}</small></div><button class="account-button account-button-secondary" data-action="revoke-session" data-id="${esc(session.id)}">${session.current ? 'Sign out' : 'Revoke'}</button></article>`).join('')}</div>` : '<div class="account-empty"><b>No active sessions</b></div>';
  const logins = state.loginHistory.map(login => ({
    title: 'Successful sign-in',
    detail: login.userAgent,
    userAgent: 'ForenChain account',
    createdAt: login.createdAt,
    kind: 'check'
  }));
  const recovery = state.recoveryCodes.length
    ? `<div class="account-recovery-box"><b>Save these recovery codes now</b><p>Each code works once. They will not be shown again after leaving this page.</p><code>${state.recoveryCodes.map(esc).join('<br>')}</code></div>`
    : '';
  return `${accountSectionHeading('SECURITY & PRIVACY', 'Security & privacy', 'Protect your account and review where it is signed in.')}<div class="account-suggestion security-suggestion">${icon('info', 15)}<div><b>Suggestion</b><p>Enable an authenticator app and revoke sessions you do not recognize.</p></div></div>${passwordForm}${recovery}<div class="account-subsection-heading"><h3>Two-factor authentication</h3><p>Authenticator codes are time-based. Recovery codes are stored as hashes.</p></div>${totpSection()}<div class="account-subsection-heading"><h3>Active sessions</h3><p>Only sessions belonging to this account are listed.</p></div>${sessionCards}<div class="account-subsection-heading"><h3>Login history</h3><p>Successful sign-ins recorded for this account.</p></div>${accountActivityList(logins, 'Successful sign-ins will appear here.')}`;
}

function preferencesSection() {
  const preferences = state.account?.preferences || {};
  const notifications = preferences.notifications || {};
  return `${accountSectionHeading('PREFERENCES', 'Preferences', 'Choose how the ForenChain workspace should behave for you.')}<form id="account-preferences-form" class="account-edit-form"><div class="account-preference-group"><div><b>Notifications</b><small>Notification choices are saved; delivery channels depend on system configuration.</small></div>${[['evidenceUpdates', 'Evidence review updates'], ['caseUpdates', 'Case activity'], ['securityAlerts', 'Security alerts']].map(([key, label]) => `<label class="account-toggle"><span>${esc(label)}</span><input type="checkbox" name="${key}" ${notifications[key] !== false ? 'checked' : ''}><i></i></label>`).join('')}</div><div class="account-form-grid account-select-grid"><label class="account-input"><span>Theme</span><select name="theme"><option value="dark" ${preferences.theme === 'dark' ? 'selected' : ''}>Night mode</option><option value="light" ${preferences.theme === 'light' ? 'selected' : ''}>Day mode</option><option value="system" ${preferences.theme === 'system' ? 'selected' : ''}>System default</option></select></label><label class="account-input"><span>Language preference</span><select name="language"><option value="en" ${preferences.language === 'en' ? 'selected' : ''}>English</option><option value="hi" ${preferences.language === 'hi' ? 'selected' : ''}>Hindi</option></select></label></div><button class="account-button" type="submit">Save preferences</button></form>${accountSuggestion('Keep security alerts on and choose the theme you can read comfortably. Hindi can be saved as your preference, but the interface is currently translated only in English.')}`;
}

function activitySection() {
  const user = state.account?.user || state.user || {};
  const history = user.role === 'investigator'
    ? activityRecords.map(item => ({ ...item, title: item.action, detail: `${item.item} · ${item.id}` }))
    : [];
  const deactivation = user.role === 'investigator'
    ? `<form id="deactivate-account-form" class="account-deactivate"><div class="account-deactivate-copy"><b>Deactivate account</b><small>This disables sign-in and revokes all active sessions. Case and evidence records are retained for audit integrity.</small>${accountInput('Current password', 'currentPassword', '', 'password', { required: true, maxLength: 200, autoComplete: 'current-password' })}${state.account?.security?.totpEnabled ? accountInput('Authenticator code', 'code', '', 'text', { required: true, maxLength: 6, autoComplete: 'one-time-code' }) : ''}${accountInput('Type DEACTIVATE to confirm', 'confirmation', '', 'text', { required: true, maxLength: 10 })}</div><button class="account-button account-button-danger" type="submit">Deactivate account</button></form>`
    : `<div class="account-admin-note">${icon('info', 15)} Environment-configured administrator accounts cannot be deactivated from this screen.</div>`;
  return `${accountSectionHeading('ACCOUNT ACTIVITY', 'Account activity', 'Review the account actions and investigation events attributed to you.')}<div class="account-subsection-heading"><h3>Activity history</h3><p>Activity records are retained for chain-of-custody auditing.</p></div>${accountActivityList(history, 'Your case and evidence activity will appear here.')}${accountSuggestion('Review activity regularly. If a sign-in or case action looks unfamiliar, revoke other sessions from Security & Privacy and notify an administrator.')}${deactivation}`;
}

function accountSectionContent() {
  if (state.accountSection === 'professional') return professionalSection();
  if (state.accountSection === 'security') return securitySection();
  if (state.accountSection === 'preferences') return preferencesSection();
  if (state.accountSection === 'activity') return activitySection();
  return personalSection();
}

function accountPage() {
  const sections = [
    ['personal', 'Personal Information', 'user'],
    ['professional', 'Professional Profile', 'file'],
    ['security', 'Security & Privacy', 'shield'],
    ['preferences', 'Preferences', 'settings'],
    ['activity', 'Account Activity', 'activity']
  ];
  const colorMode = isDarkTheme(state.account?.preferences?.theme || 'dark') ? 'dark' : 'light';
  return `<section class="account-page" data-color-mode="${colorMode}"><header class="account-hero"><div><span class="account-kicker">FORENCHAIN / ACCOUNT</span><h2>Account center</h2><p>Edit your profile, professional details, security, and preferences.</p></div><span class="account-hero-mark">${icon('user', 28)}</span></header><div class="account-layout"><nav class="account-nav" aria-label="Account sections">${sections.map(([key, label, iconName]) => `<button class="account-nav-item ${state.accountSection === key ? 'active' : ''}" type="button" data-action="account-section" data-section="${key}" aria-current="${state.accountSection === key ? 'page' : 'false'}"><span class="account-nav-icon">${icon(iconName, 17)}</span><span><b>${esc(label)}</b></span>${icon('chevron', 15)}</button>`).join('')}</nav><section class="account-panel">${accountSectionContent()}</section></div></section>`;
}

function pageContent() {
  if (state.page === 'overview') return overview();
  if (state.page === 'cases') return casesPage();
  if (state.page === 'evidence') return evidenceCard();
  if (state.page === 'users' && isAdmin()) return usersPage();
  if (state.page === 'blockchain' && isAdmin()) return blockchainPage();
  if (state.page === 'verify') return verifyPage();
  if (state.page === 'custody') return custodyPage();
  return accountPage();
}

function detailDrawer() {
  const row = evidenceRecords.find(record => record.id === state.selected);
  if (!row) return '';
  const previewUrl = `/api/evidence/${encodeURIComponent(row.id)}/preview`;
  const preview = row.hasFile && ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(row.mimeType)
    ? `<div class="evidence-preview"><h3>FILE PREVIEW</h3><img src="${previewUrl}" alt="${esc(row.title)}"></div>`
    : row.hasFile && row.mimeType === 'application/pdf'
      ? `<div class="evidence-preview"><h3>FILE PREVIEW</h3><iframe src="${previewUrl}" title="Preview of ${esc(row.title)}" sandbox></iframe></div>`
      : '';
  const review = isAdmin() && row.reviewStatus === 'Pending' ? `<div class="detail-section review-controls"><h3>ADMIN REVIEW</h3><textarea class="text-input" id="review-note" rows="3" placeholder="Required for rejection or information requests.">${esc(row.reviewNote || '')}</textarea><div class="review-actions"><button class="button button-light" data-action="review" data-status="Approved" data-id="${esc(row.id)}">Approve</button><button class="button button-secondary" data-action="review" data-status="Rejected" data-id="${esc(row.id)}">Reject</button><button class="button button-secondary" data-action="review" data-status="Additional Information Required" data-id="${esc(row.id)}">Request information</button></div></div>` : '';
  const responseForm = !isAdmin() && row.reviewStatus === 'Additional Information Required' ? `<div class="detail-section"><h3>PROVIDE ADDITIONAL INFORMATION</h3><textarea class="text-input" id="information-response" rows="3" maxlength="2000" placeholder="Respond to the administrator's request."></textarea><button class="button button-dark" data-action="submit-information" data-id="${esc(row.id)}">Submit information</button></div>` : '';
  return `<div class="drawer-backdrop" data-action="close-drawer"><aside class="detail-drawer" data-stop><div class="drawer-head"><span class="eyebrow">EVIDENCE RECORD</span><button class="icon-button" data-action="close-drawer">${icon('close')}</button></div><div class="drawer-title"><span class="file-type-icon mint">${icon('file', 21)}</span><div><h2>${esc(row.title)}</h2><span>${esc(row.id)} · ${esc(row.caseId || 'Legacy record')}</span></div></div><p class="drawer-desc">${esc(row.description)}</p>${preview}<div class="detail-section"><h3>WORKFLOW STATUS</h3><div class="detail-pair"><span>Admin review</span>${statusPill(row.reviewStatus)}</div><div class="detail-pair"><span>File integrity</span>${statusPill(row.integrityStatus)}</div><div class="detail-pair"><span>Blockchain</span>${statusPill(row.blockchainStatus)}</div><div class="detail-pair"><span>Case</span><b>${esc(row.caseName || row.caseId || 'Legacy record')}</b></div><div class="detail-pair"><span>Uploaded by</span><b>${esc(row.investigator)}</b></div><div class="detail-pair"><span>Collected</span><b>${esc(row.collectionDate ? new Date(row.collectionDate).toLocaleDateString() : 'Not specified')}</b></div>${row.reviewNote ? `<div class="review-note"><b>Review note</b><p>${esc(row.reviewNote)}</p></div>` : ''}${row.informationResponse ? `<div class="review-note"><b>Investigator response</b><p>${esc(row.informationResponse)}</p></div>` : ''}</div><div class="detail-section"><h3>SHA-256 FINGERPRINT</h3><div class="full-hash">${esc(row.hash)}</div></div><div class="detail-section"><h3>BLOCKCHAIN TRANSACTION</h3><div class="full-hash">${esc(row.blockchainTxHash || 'Not registered')}</div><small class="detail-hint">${esc(row.contractAddress || '')}</small></div>${review}${responseForm}<div class="drawer-actions">${row.hasFile ? `<a class="button button-secondary" href="/api/evidence/${encodeURIComponent(row.id)}/file" download>${icon('download', 16)} Download stored file</a><button class="button button-dark" data-action="verify-stored" data-id="${esc(row.id)}">${icon('shield', 16)} Verify stored file</button>` : ''}</div></aside></div>`;
}

function uploadModal() {
  if (state.modal !== 'upload') return '';
  const openCases = state.cases.filter(record => record.status === 'Open');
  return `<div class="modal-backdrop" data-action="close-modal"><section class="register-modal" data-stop><div class="modal-head"><div><span class="eyebrow">CASE EVIDENCE</span><h2>Upload evidence</h2><p>SHA-256 is generated during the GridFS upload and registered on the local chain.</p></div><button class="icon-button" data-action="close-modal">${icon('close')}</button></div>${openCases.length ? `<form id="upload-form"><label class="form-label" for="upload-case">CASE</label><div class="select-wrap"><select id="upload-case" name="caseId" required>${openCases.map(record => `<option value="${esc(record.id)}">${esc(record.id)} · ${esc(record.name)}</option>`).join('')}</select>${icon('chevrondown', 16)}</div><label class="form-label" for="evidence-title">EVIDENCE NAME</label><input class="text-input" id="evidence-title" name="title" maxlength="200" placeholder="e.g. CCTV recording" required><label class="form-label" for="evidence-file">EVIDENCE FILE</label><label class="upload-inline" for="evidence-file"><span>${icon('upload', 17)}<b id="upload-label">Choose a document, photo, audio, or video</b></span><input id="evidence-file" name="file" type="file" required></label><div class="two-fields"><div><label class="form-label" for="evidence-type">TYPE</label><select class="text-input" id="evidence-type" name="type"><option>Document</option><option>Photo</option><option>Image</option><option>Video</option><option>Audio</option><option>Log file</option><option>Disk image</option><option>Email</option><option>Other</option></select></div><div><label class="form-label" for="evidence-category">CATEGORY</label><input class="text-input" id="evidence-category" name="category" maxlength="64" placeholder="Optional"></div></div><label class="form-label" for="collection-date">COLLECTION DATE</label><input class="text-input" id="collection-date" name="collectionDate" type="date"><label class="form-label" for="evidence-description">COLLECTION NOTES</label><textarea class="text-input" id="evidence-description" name="description" rows="3" maxlength="2000" placeholder="Relevant collection information."></textarea><div class="form-info">${icon('shield', 15)} Maximum file size: ${esc(state.maxUploadSize || '50 MB')}. Review, integrity, and blockchain status are independent.</div><div class="modal-actions"><button type="button" class="button button-secondary" data-action="close-modal">Cancel</button><button type="submit" class="button button-dark">${icon('upload', 16)} Upload evidence</button></div></form>` : `<div class="empty-state"><b>Create an open case first</b><p>Evidence uploads must be linked to an investigation case.</p><button class="button button-dark" data-action="go-cases">Go to cases</button></div>`}</section></div>`;
}

function render() {
  if (!state.authenticated) {
    app.innerHTML = loginPage();
  } else {
    app.innerHTML = `<div class="app-shell">${sidebar()}<main class="main-area">${topbar()}<div class="page-content">${pageContent()}</div><footer class="app-footer"><span>© 2026 ForenChain</span><span>Evidence integrity, made accountable <i>✳</i></span><span>Local development prototype</span></footer></main></div>${detailDrawer()}${uploadModal()}<div class="toast ${state.toast ? 'show' : ''}">${icon('check', 16)}<span>${esc(state.toast)}</span></div>`;
  }
  bind();
}

function notify(message) {
  state.toast = message;
  render();
  setTimeout(() => {
    state.toast = '';
    if (state.authenticated) render();
  }, 2800);
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('json')) {
    if ([502, 503, 504].includes(response.status)) throw new Error('ForenChain API is unavailable. Check MongoDB and run `npm run dev:all`.');
    throw new Error(`Unexpected API response (HTTP ${response.status}). Check the backend service and Vite proxy.`);
  }
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error('The API returned malformed JSON. Check the backend logs.');
  }
  if (!response.ok) {
    const error = new Error(body.error || 'The request could not be completed.');
    error.status = response.status;
    throw error;
  }
  return body;
}

async function loadWorkspace() {
  const endpoints = ['/api/cases', '/api/evidence', '/api/activity'];
  if (isAdmin()) endpoints.push('/api/users', '/api/blockchain');
  const results = await Promise.all(endpoints.map(endpoint => requestJson(endpoint)));
  state.cases = results[0];
  evidenceRecords.splice(0, evidenceRecords.length, ...results[1]);
  activityRecords.splice(0, activityRecords.length, ...results[2]);
  if (isAdmin()) {
    state.users = results[3];
    state.blockchain = results[4];
  }
}

async function loadAccountCenter() {
  const [account, sessions, loginHistory] = await Promise.all([
    requestJson('/api/account'),
    requestJson('/api/account/sessions'),
    requestJson('/api/account/login-history')
  ]);
  state.account = account;
  state.accountSessions = sessions;
  state.loginHistory = loginHistory;
  document.body.dataset.theme = account.preferences.theme;
  document.documentElement.lang = account.preferences.language;
}

async function submitAuth(form) {
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  state.loginError = '';
  try {
    const registering = state.authMode === 'register';
    const body = await requestJson(registering ? '/api/auth/register' : '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    if (body.twoFactorRequired) {
      state.loginChallenge = body.challengeId;
      render();
      return;
    }
    state.loginChallenge = '';
    state.user = body.user;
    state.authenticated = true;
    state.authMode = 'login';
    state.page = 'overview';
    await loadWorkspace();
    await loadAccountCenter();
    render();
  } catch (error) {
    state.loginError = error.message || 'Unable to sign in.';
    render();
  }
}

async function submitLoginChallenge(form) {
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  state.loginError = '';
  try {
    const body = await requestJson('/api/auth/login/2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeId: state.loginChallenge,
        code: new FormData(form).get('code')
      })
    });
    state.loginChallenge = '';
    state.user = body.user;
    state.authenticated = true;
    state.page = 'overview';
    await loadWorkspace();
    await loadAccountCenter();
    render();
  } catch (error) {
    state.loginError = error.message || 'Unable to verify sign-in.';
    render();
  }
}

async function createCase(form) {
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    await requestJson('/api/cases', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form)))
    });
    await loadWorkspace();
    state.toast = 'Case created';
    render();
  } catch (error) {
    notify(error.message || 'Unable to create the case.');
    app.querySelector('#case-form [type="submit"]')?.removeAttribute('disabled');
  }
}

async function uploadEvidence(form) {
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    const record = await requestJson('/api/evidence', { method: 'POST', body: new FormData(form) });
    evidenceRecords.unshift(record);
    await loadWorkspace();
    state.modal = '';
    state.page = 'evidence';
    state.toast = record.blockchainStatus === 'Registered' ? 'Evidence uploaded and hash registered on the local chain' : 'Evidence uploaded; blockchain registration needs attention';
    render();
  } catch (error) {
    notify(error.message || 'Unable to upload evidence.');
    app.querySelector('#upload-form [type="submit"]')?.removeAttribute('disabled');
  }
}

async function verifyFile() {
  const input = app.querySelector('#verify-file');
  const id = app.querySelector('#verify-select')?.value;
  if (!id || !input?.files?.[0]) return notify('Choose evidence and a file to verify.');
  const button = app.querySelector('[data-action="verify-file"]');
  button.disabled = true;
  button.textContent = 'Hashing file…';
  try {
    const form = new FormData();
    form.append('file', input.files[0]);
    const result = await requestJson(`/api/evidence/${encodeURIComponent(id)}/verify-file`, { method: 'POST', body: form });
    state.verifyResult = { matches: result.matches, fileHash: result.fileHash };
    await loadWorkspace();
    render();
  } catch (error) {
    notify(error.message || 'Unable to verify the file.');
  }
}

async function verifyStored(id) {
  try {
    const result = await requestJson(`/api/evidence/${encodeURIComponent(id)}/verify`, { method: 'POST' });
    const index = evidenceRecords.findIndex(record => record.id === id);
    if (index >= 0) evidenceRecords.splice(index, 1, result.record);
    await loadWorkspace();
    state.toast = result.matches ? 'Stored file integrity verified' : 'Stored file integrity check failed';
    render();
  } catch (error) {
    notify(error.message || 'Unable to verify the stored file.');
  }
}

async function reviewEvidence(id, status) {
  const notes = app.querySelector('#review-note')?.value || '';
  try {
    await requestJson(`/api/evidence/${encodeURIComponent(id)}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, notes })
    });
    await loadWorkspace();
    state.selected = id;
    state.toast = `Evidence review updated: ${status}`;
    render();
  } catch (error) {
    notify(error.message || 'Unable to save the evidence review.');
  }
}

async function submitInformation(id) {
  const response = app.querySelector('#information-response')?.value || '';
  try {
    await requestJson(`/api/evidence/${encodeURIComponent(id)}/information`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ response })
    });
    await loadWorkspace();
    state.selected = id;
    state.toast = 'Additional information submitted';
    render();
  } catch (error) {
    notify(error.message || 'Unable to submit additional information.');
  }
}

async function saveAccountProfile(form) {
  const formData = new FormData(form);
  const values = Object.fromEntries(formData);
  const profile = {};
  const identity = {};
  const personal = form.dataset.accountSection === 'personal';
  if (personal) {
    Object.assign(identity, { username: values.username, email: values.email });
    Object.assign(profile, { fullName: values.fullName, phoneNumber: values.phoneNumber });
  } else {
    Object.assign(profile, {
      organization: values.organization,
      department: values.department,
      designation: values.designation,
      investigatorId: values.investigatorId
    });
  }
  try {
    const account = await requestJson('/api/account/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: values.currentPassword, identity, profile })
    });
    state.account = account;
    state.user = account.user;
    form.reset();
    await loadAccountCenter();
    notify('Profile changes saved');
  } catch (error) {
    notify(error.message || 'Unable to save profile changes.');
  }
}

function updateThemeToggle() {
  const theme = state.account?.preferences?.theme || 'dark';
  const isDark = isDarkTheme(theme);
  const nextMode = isDark ? 'day' : 'night';
  const button = app.querySelector('.theme-toggle');
  if (!button) return;
  button.setAttribute('aria-label', `Switch to ${nextMode} mode`);
  button.title = `Switch to ${nextMode} mode`;
  button.innerHTML = icon(isDark ? 'sun' : 'moon', 17);
}

async function persistThemePreference(theme) {
  const currentPreferences = state.account?.preferences || {};
  const result = await requestJson('/api/account/preferences', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      notifications: currentPreferences.notifications || {
        evidenceUpdates: true,
        caseUpdates: true,
        securityAlerts: true
      },
      theme,
      language: currentPreferences.language || 'en'
    })
  });
  state.account.preferences = result.preferences;
  document.body.dataset.theme = result.preferences.theme;
  document.documentElement.lang = result.preferences.language;
  const accountPageElement = app.querySelector('.account-page');
  if (accountPageElement) {
    accountPageElement.dataset.colorMode = isDarkTheme(result.preferences.theme) ? 'dark' : 'light';
  }
  updateThemeToggle();
}

async function toggleTheme() {
  const currentTheme = state.account?.preferences?.theme || 'dark';
  const theme = isDarkTheme(currentTheme) ? 'light' : 'dark';
  try {
    await persistThemePreference(theme);
    render();
  } catch (error) {
    notify(error.message || 'Unable to change display mode.');
  }
}

async function savePreferences(form) {
  const fields = new FormData(form);
  const notifications = Object.fromEntries(
    ['evidenceUpdates', 'caseUpdates', 'securityAlerts']
      .map(key => [key, form.elements.namedItem(key).checked])
  );
  try {
    const result = await requestJson('/api/account/preferences', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        notifications,
        theme: fields.get('theme'),
        language: fields.get('language')
      })
    });
    state.account.preferences = result.preferences;
    document.body.dataset.theme = result.preferences.theme;
    document.documentElement.lang = result.preferences.language;
    const accountPageElement = app.querySelector('.account-page');
    if (accountPageElement) {
      accountPageElement.dataset.colorMode = isDarkTheme(result.preferences.theme) ? 'dark' : 'light';
    }
    updateThemeToggle();
    notify('Preferences saved');
  } catch (error) {
    notify(error.message || 'Unable to save preferences.');
  }
}

async function changeAccountPassword(form) {
  const values = Object.fromEntries(new FormData(form));
  if (values.newPassword !== values.confirmPassword) return notify('New passwords do not match.');
  try {
    await requestJson('/api/account/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword: values.currentPassword, newPassword: values.newPassword })
    });
    form.reset();
    await loadAccountCenter();
    notify('Password changed; other sessions have been signed out');
  } catch (error) {
    notify(error.message || 'Unable to change password.');
  }
}

async function startTotpSetup(form) {
  const currentPassword = new FormData(form).get('currentPassword');
  try {
    state.totpSetup = await requestJson('/api/account/totp/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword })
    });
    state.recoveryCodes = [];
    render();
  } catch (error) {
    notify(error.message || 'Unable to start two-factor setup.');
  }
}

async function enableTotp(form) {
  const code = new FormData(form).get('code');
  try {
    const result = await requestJson('/api/account/totp/enable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code })
    });
    state.totpSetup = null;
    state.recoveryCodes = result.recoveryCodes;
    await loadAccountCenter();
    render();
  } catch (error) {
    notify(error.message || 'Unable to enable two-factor authentication.');
  }
}

async function disableTotp(form) {
  const values = Object.fromEntries(new FormData(form));
  try {
    await requestJson('/api/account/totp/disable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values)
    });
    form.reset();
    state.recoveryCodes = [];
    await loadAccountCenter();
    notify('Two-factor authentication disabled');
  } catch (error) {
    notify(error.message || 'Unable to disable two-factor authentication.');
  }
}

async function revokeAccountSession(id) {
  try {
    const result = await requestJson(`/api/account/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (result.current) {
      state.authenticated = false;
      state.user = null;
      state.account = null;
      state.accountSessions = [];
      state.loginHistory = [];
      state.loginError = '';
      render();
      return;
    }
    await loadAccountCenter();
    notify('Session revoked');
  } catch (error) {
    notify(error.message || 'Unable to revoke session.');
  }
}

async function deactivateAccount(form) {
  const values = Object.fromEntries(new FormData(form));
  if (values.confirmation !== 'DEACTIVATE') return notify('Type DEACTIVATE to confirm.');
  try {
    await requestJson('/api/account/deactivate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values)
    });
    state.authenticated = false;
    state.user = null;
    state.account = null;
    state.accountSessions = [];
    state.loginHistory = [];
    state.loginError = 'Your investigator account has been deactivated.';
    render();
  } catch (error) {
    notify(error.message || 'Unable to deactivate this account.');
  }
}

async function uploadAccountAvatar(form) {
  const file = form.elements.namedItem('avatar')?.files?.[0];
  if (!file) return notify('Choose a JPEG, PNG, or WebP image first.');
  try {
    const result = await requestJson('/api/account/avatar', { method: 'PUT', body: file });
    state.account.avatarUrl = `${result.avatarUrl}?v=${Date.now()}`;
    form.reset();
    render();
    notify('Profile picture updated');
  } catch (error) {
    notify(error.message || 'Unable to update profile picture.');
  }
}

async function logout() {
  try {
    await requestJson('/api/auth/logout', { method: 'POST' });
    state.authenticated = false;
    state.user = null;
    state.selected = null;
    state.modal = '';
    state.loginError = '';
    state.account = null;
    state.accountSessions = [];
    state.loginHistory = [];
    state.totpSetup = null;
    state.recoveryCodes = [];
    render();
  } catch (error) {
    notify(error.message || 'Unable to sign out.');
  }
}

function bind() {
  if (!state.authenticated) {
    const challengeForm = app.querySelector('#two-factor-form');
    challengeForm?.addEventListener('submit', event => { event.preventDefault(); submitLoginChallenge(challengeForm); });
    app.querySelector('[data-action="cancel-2fa"]')?.addEventListener('click', () => {
      state.loginChallenge = '';
      state.loginError = '';
      render();
    });
    const form = app.querySelector('#auth-form');
    form?.addEventListener('submit', event => { event.preventDefault(); submitAuth(form); });
    app.querySelector('[data-action="toggle-auth"]')?.addEventListener('click', () => {
      state.authMode = state.authMode === 'login' ? 'register' : 'login';
      state.loginChallenge = '';
      state.loginError = '';
      render();
    });
    return;
  }
  app.querySelectorAll('[data-page]').forEach(element => element.addEventListener('click', async () => {
    state.page = element.dataset.page;
    state.mobileNav = false;
    if (state.page === 'profile') {
      try {
        await loadAccountCenter();
      } catch (error) {
        notify(error.message || 'Unable to load account settings.');
        return;
      }
    }
    render();
  }));
  app.querySelectorAll('[data-action]').forEach(element => element.addEventListener('click', async event => {
    const action = element.dataset.action;
    if (action === 'open-upload') { state.modal = 'upload'; render(); }
    else if (action === 'close-modal') {
      if (event.target === element) { state.modal = ''; render(); }
    }
    else if (action === 'close-drawer') {
      if (event.target === element || element.tagName === 'BUTTON') { state.selected = null; render(); }
    } else if (action === 'mobile-menu') { state.mobileNav = !state.mobileNav; render(); }
    else if (action === 'toggle-theme') await toggleTheme();
    else if (action === 'account-section') { state.accountSection = element.dataset.section; render(); }
    else if (action === 'revoke-session') await revokeAccountSession(element.dataset.id);
    else if (action === 'logout') await logout();
    else if (action === 'verify-file') await verifyFile();
    else if (action === 'verify-stored') await verifyStored(element.dataset.id);
    else if (action === 'review') await reviewEvidence(element.dataset.id, element.dataset.status);
    else if (action === 'submit-information') await submitInformation(element.dataset.id);
    else if (action === 'toggle-auth') { state.authMode = 'login'; render(); }
    else if (action === 'go-cases') { state.modal = ''; state.page = 'cases'; render(); }
    else if (action === 'case-status') {
      try {
        await requestJson(`/api/cases/${encodeURIComponent(element.dataset.id)}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: element.dataset.status })
        });
        await loadWorkspace();
        render();
      } catch (error) { notify(error.message || 'Unable to update case status.'); }
    } else if (action === 'user-toggle') {
      try {
        await requestJson(`/api/users/${encodeURIComponent(element.dataset.id)}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: element.dataset.active === 'true' })
        });
        await loadWorkspace();
        render();
      } catch (error) { notify(error.message || 'Unable to update investigator access.'); }
    } else if (action === 'retry-chain') {
      try {
        await requestJson(`/api/evidence/${encodeURIComponent(element.dataset.id)}/blockchain/register`, { method: 'POST' });
        await loadWorkspace();
        state.toast = 'Hash registered on the local chain';
        render();
      } catch (error) { notify(error.message || 'Unable to register evidence hash.'); }
    }
  }));
  app.querySelectorAll('[data-evidence]').forEach(element => {
    const open = () => { state.selected = element.dataset.evidence; render(); };
    element.addEventListener('click', open);
    element.addEventListener('keydown', event => { if (event.key === 'Enter') open(); });
  });
  const search = app.querySelector('#global-search');
  search?.addEventListener('input', () => {
    const position = search.selectionStart;
    state.query = search.value;
    render();
    const next = app.querySelector('#global-search');
    next?.focus();
    next?.setSelectionRange(position, position);
  });
  app.querySelector('#status-filter')?.addEventListener('change', event => { state.filter = event.target.value; render(); });
  const caseForm = app.querySelector('#case-form');
  caseForm?.addEventListener('submit', event => { event.preventDefault(); createCase(caseForm); });
  const personalForm = app.querySelector('#account-personal-form');
  personalForm?.addEventListener('submit', event => { event.preventDefault(); saveAccountProfile(personalForm); });
  const professionalForm = app.querySelector('#account-professional-form');
  professionalForm?.addEventListener('submit', event => { event.preventDefault(); saveAccountProfile(professionalForm); });
  const preferencesForm = app.querySelector('#account-preferences-form');
  preferencesForm?.addEventListener('submit', event => { event.preventDefault(); savePreferences(preferencesForm); });
  const themeSelect = preferencesForm?.elements.namedItem('theme');
  themeSelect?.addEventListener('change', async () => {
    const previousTheme = state.account?.preferences?.theme || 'dark';
    try {
      await persistThemePreference(themeSelect.value);
    } catch (error) {
      themeSelect.value = previousTheme;
      notify(error.message || 'Unable to save theme preference.');
    }
  });
  const passwordForm = app.querySelector('#account-password-form');
  passwordForm?.addEventListener('submit', event => { event.preventDefault(); changeAccountPassword(passwordForm); });
  const totpSetupForm = app.querySelector('#totp-setup-form');
  totpSetupForm?.addEventListener('submit', event => { event.preventDefault(); startTotpSetup(totpSetupForm); });
  const totpEnableForm = app.querySelector('#totp-enable-form');
  totpEnableForm?.addEventListener('submit', event => { event.preventDefault(); enableTotp(totpEnableForm); });
  const totpDisableForm = app.querySelector('#totp-disable-form');
  totpDisableForm?.addEventListener('submit', event => { event.preventDefault(); disableTotp(totpDisableForm); });
  const deactivateForm = app.querySelector('#deactivate-account-form');
  deactivateForm?.addEventListener('submit', event => { event.preventDefault(); deactivateAccount(deactivateForm); });
  const avatarForm = app.querySelector('#avatar-form');
  avatarForm?.addEventListener('submit', event => { event.preventDefault(); uploadAccountAvatar(avatarForm); });
  const uploadForm = app.querySelector('#upload-form');
  uploadForm?.addEventListener('submit', event => { event.preventDefault(); uploadEvidence(uploadForm); });
  app.querySelector('#evidence-file')?.addEventListener('change', event => {
    const file = event.target.files[0];
    const label = app.querySelector('#upload-label');
    if (label) label.textContent = file?.name || 'Choose a document, photo, audio, or video';
  });
  app.querySelector('#verify-file')?.addEventListener('change', event => {
    const file = event.target.files[0];
    const name = app.querySelector('#verify-file-name');
    if (name) name.textContent = file ? `Selected: ${file.name}` : '';
  });
  app.querySelector('#verify-select')?.addEventListener('change', event => {
    state.verifyResult = null;
    const record = evidenceRecords.find(item => item.id === event.target.value);
    const hash = app.querySelector('#current-hash');
    if (hash) hash.textContent = record?.hash || 'No evidence selected';
  });
  const modal = app.querySelector('.modal-backdrop');
  modal?.addEventListener('click', event => {
    if (event.target === modal) { state.modal = ''; render(); }
  });
  const drawer = app.querySelector('.drawer-backdrop');
  drawer?.addEventListener('click', event => {
    if (event.target === drawer) { state.selected = null; render(); }
  });
}

window.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    app.querySelector('#global-search')?.focus();
  }
  if (event.key === 'Escape') {
    state.modal = '';
    state.selected = null;
    state.mobileNav = false;
    render();
  }
});

async function restoreSession() {
  try {
    const config = await requestJson('/api/config');
    state.maxUploadSize = config.maxUploadBytes < 1024 * 1024
      ? `${Math.max(1, Math.round(config.maxUploadBytes / 1024))} KB`
      : `${(config.maxUploadBytes / 1024 / 1024).toFixed(1)} MB`;
    state.blockchain = { available: Boolean(config.blockchainAvailable), contractAddress: config.blockchainContract || null, chainId: 31337 };
    const body = await requestJson('/api/auth/me');
    state.user = body.user;
    state.authenticated = true;
    await loadWorkspace();
    await loadAccountCenter();
  } catch (error) {
    if (error.status !== 401) state.loginError = error.message || 'Unable to contact the ForenChain API.';
  }
  render();
}

render();
restoreSession();
