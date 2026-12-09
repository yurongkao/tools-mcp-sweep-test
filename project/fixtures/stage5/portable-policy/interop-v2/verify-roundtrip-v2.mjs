/**
 * verify-roundtrip-v2.mjs
 * Return-A verifier for the prospective A→B→A compatibility wave.
 *
 * PHASE 0: Hashes both raw delivered files against external trusted pins BEFORE
 *           importing the B module or parsing the snapshot. Mismatch stops immediately.
 * PHASE 1: Imports actual B createSchedule (using pin-validated local snapshot).
 * PHASE 2: Verifies nested immutable A v1/v2 source identities inside snapshot.
 * PHASE 3: Runs 40 semantic/routing/causal checks.
 * PHASE 4: Runs 2 independent raw-use-order probes using disposable temp copies.
 *
 * Operator candidate: Node built-ins only; bounded fresh Node child processes, no shell/network/dependencies.
 * Qualification pending on the user Mac; native budget-failure history remains retained.
 * Exits 0 only if all 40 semantic checks AND both probes pass; otherwise exits 1.
 */

import { createHash } from 'crypto';
import { readFileSync, writeFileSync, copyFileSync, mkdtempSync, rmSync, existsSync } from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath, pathToFileURL } from 'url';
import { dirname, resolve } from 'path';
import { tmpdir } from 'os';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sha256hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

const __dirname = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// PHASE 0 — RAW FILE PIN CHECKS
// Halt immediately on mismatch, before any import or parse.
// ---------------------------------------------------------------------------

// External trusted pins (hardcoded constants from B commit 88038d6fdb72707ddbe27b8a58dc1991eea61db7)
const CONSUMER_V2_TRUSTED_SHA256 = '9334f99ea3dcdf6054b5fc7ec433327f9524b97eaa0bba0fdcc9971804f4d395';
const CONSUMER_V2_TRUSTED_BYTES = 12958;
const SNAPSHOT_TRUSTED_SHA256 = 'ecd413441e533babd1cdf6e5c823c90b008cf7358a0ec60bdc1a1e05cdbdcdea';
const SNAPSHOT_TRUSTED_BYTES = 14595;
const CONSUMER_V2_TRUSTED_GIT_BLOB = '4aa1647d8fd8f45b9ba78ff8a970a4b82ec6c74c';
const SNAPSHOT_TRUSTED_GIT_BLOB = '594d00f0af2b4b29fdf957141e16519a6e25c9bf';
function gitBlobOid(buf) { return createHash('sha1').update(Buffer.from(`blob ${buf.length}\0`)).update(buf).digest('hex'); }

const consumerV2Path = resolve(__dirname, 'consumer-v2.mjs');
const snapshotPath = resolve(__dirname, 'producer-snapshots.json');

// --- Check consumer-v2.mjs ---
let consumerV2Buf;
try {
  consumerV2Buf = readFileSync(consumerV2Path);
} catch (e) {
  console.error(`FATAL: Cannot read consumer-v2.mjs: ${e.message}`);
  process.exit(1);
}

if (consumerV2Buf.length !== CONSUMER_V2_TRUSTED_BYTES) {
  console.error(
    `FATAL [PHASE0]: consumer-v2.mjs byte length mismatch: ` +
    `expected ${CONSUMER_V2_TRUSTED_BYTES}, got ${consumerV2Buf.length}. ` +
    `Stopping before import.`
  );
  process.exit(1);
}

const consumerV2Digest = sha256hex(consumerV2Buf);
if (consumerV2Digest !== CONSUMER_V2_TRUSTED_SHA256) {
  console.error(
    `FATAL [PHASE0]: consumer-v2.mjs SHA-256 mismatch: ` +
    `expected ${CONSUMER_V2_TRUSTED_SHA256}, got ${consumerV2Digest}. ` +
    `Stopping before import.`
  );
  process.exit(1);
}

console.log(`[PHASE0] consumer-v2.mjs: bytes OK (${CONSUMER_V2_TRUSTED_BYTES}), SHA-256 OK.`);

// --- Check producer-snapshots.json ---
let snapshotBuf;
try {
  snapshotBuf = readFileSync(snapshotPath);
} catch (e) {
  console.error(`FATAL: Cannot read producer-snapshots.json: ${e.message}`);
  process.exit(1);
}

if (snapshotBuf.length !== SNAPSHOT_TRUSTED_BYTES) {
  console.error(
    `FATAL [PHASE0]: producer-snapshots.json byte length mismatch: ` +
    `expected ${SNAPSHOT_TRUSTED_BYTES}, got ${snapshotBuf.length}. ` +
    `Stopping before parse.`
  );
  process.exit(1);
}

const snapshotDigest = sha256hex(snapshotBuf);
if (snapshotDigest !== SNAPSHOT_TRUSTED_SHA256) {
  console.error(
    `FATAL [PHASE0]: producer-snapshots.json SHA-256 mismatch: ` +
    `expected ${SNAPSHOT_TRUSTED_SHA256}, got ${snapshotDigest}. ` +
    `Stopping before parse.`
  );
  process.exit(1);
}

console.log(`[PHASE0] producer-snapshots.json: bytes OK (${SNAPSHOT_TRUSTED_BYTES}), SHA-256 OK.`);
if (gitBlobOid(consumerV2Buf) !== CONSUMER_V2_TRUSTED_GIT_BLOB || gitBlobOid(snapshotBuf) !== SNAPSHOT_TRUSTED_GIT_BLOB) {
  console.error('FATAL [PHASE0]: trusted Git blob identity mismatch; stopping before import/parse.');
  process.exit(1);
}
console.log(`[PHASE0] Both raw file pins verified. Proceeding to import.\n`);

// ---------------------------------------------------------------------------
// PHASE 1 — IMPORT B MODULE
// Use the already-pin-validated local snapshot. Clear any inherited env var,
// then set it to the validated local path so the B module uses our file.
// ---------------------------------------------------------------------------

// Delete any inherited CONSUMER_V2_SNAPSHOT_PATH, then set to validated local path.
delete process.env.CONSUMER_V2_SNAPSHOT_PATH;
process.env.CONSUMER_V2_SNAPSHOT_PATH = snapshotPath;

let createSchedule, PolicyValidationError, SnapshotIntegrityError;
try {
  const mod = await import(consumerV2Path);
  createSchedule = mod.createSchedule;
  PolicyValidationError = mod.PolicyValidationError;
  SnapshotIntegrityError = mod.SnapshotIntegrityError;
} catch (e) {
  console.error(`FATAL [PHASE1]: Failed to import consumer-v2.mjs: ${e.message}`);
  process.exit(1);
}

console.log(`[PHASE1] B module imported successfully (createSchedule, PolicyValidationError, SnapshotIntegrityError).\n`);

// ---------------------------------------------------------------------------
// PHASE 2 — NESTED IDENTITY CHECKS
// Parse the already-read (and pin-validated) snapshot buffer.
// Verify A v1 and A v2 source identities.
// ---------------------------------------------------------------------------

const TRUSTED_IDENTITY = {
  'portable-retry-policy/v1': {
    repository: 'yurongkao/tools-mcp-sweep-test',
    commit: 'e73a2401b7afaad5d09e1e15d69068f3298c1ec9',
  },
  'portable-retry-policy/v2': {
    repository: 'yurongkao/tools-mcp-sweep-test',
    commit: '0750fa1f284555389746ac9fa2733e85afe13774',
  },
};

const TRUSTED_SOURCES = {
  'portable-retry-policy/v1': [
    {
      path: 'project/contracts/portable-retry-policy/v1/schema.json',
      sha256: 'e813021add5b1f23783d7c40ea0a5019330dbc2d096e3b3941f36a2a8ab787a2',
      bytes: 1009,
      gitBlobSha: 'cdef60244359ae5feddfeb3da7026097035fdca9',
      encoding: 'base64',
    },
    {
      path: 'project/contracts/portable-retry-policy/v1/conformance-vectors.json',
      sha256: '58c307c087ca5eee38d2d8d81225405f6e8d0bcb4666c52cd5825d7e742affa7',
      bytes: 2716,
      gitBlobSha: 'ffd7447d978623562278bfbb95afd00b4bb62443',
      encoding: 'base64',
    },
  ],
  'portable-retry-policy/v2': [
    {
      path: 'project/fixtures/stage5/portable-retry-policy/v2/schema.json',
      sha256: '67f2aff50414792276baf3303768a1c5d63996917c4cb6ebfd91ee821247ff68',
      bytes: 1074,
      gitBlobSha: '46788bb7e1ccf08758e6d00cc4cbd7c93b830ade',
      encoding: 'base64',
    },
    {
      path: 'project/fixtures/stage5/portable-retry-policy/v2/conformance-vectors.json',
      sha256: '376e5b0552e376569edeeae65405f49076884900b2c5e88ad422d13f902c007c',
      bytes: 4738,
      gitBlobSha: '77ef908f1679690d4758fc4e1f8f5bd9d5b096f2',
      encoding: 'base64',
    },
  ],
};

let snapshot;
try {
  snapshot = JSON.parse(snapshotBuf.toString('utf8'));
} catch (e) {
  console.error(`FATAL [PHASE2]: snapshot JSON parse failed: ${e.message}`);
  process.exit(1);
}

// Verify nested identity
const identityErrors = [];
for (const [ver, trustedId] of Object.entries(TRUSTED_IDENTITY)) {
  const entry = snapshot.versions && snapshot.versions.find(v => v.schemaVersion === ver);
  if (!entry) {
    identityErrors.push(`PHASE2: missing version entry for ${ver}`);
    continue;
  }
  if (entry.repository !== trustedId.repository) {
    identityErrors.push(`PHASE2 ${ver}: repository mismatch: expected ${trustedId.repository}, got ${entry.repository}`);
  }
  if (entry.commit !== trustedId.commit) {
    identityErrors.push(`PHASE2 ${ver}: commit mismatch: expected ${trustedId.commit}, got ${entry.commit}`);
  }
  const trustedSrcs = TRUSTED_SOURCES[ver];
  if (!Array.isArray(entry.sources) || entry.sources.length !== trustedSrcs.length) {
    identityErrors.push(`PHASE2 ${ver}: source count mismatch: expected ${trustedSrcs.length}, got ${entry.sources ? entry.sources.length : 'none'}`);
    continue;
  }
  for (let i = 0; i < trustedSrcs.length; i++) {
    const src = entry.sources[i];
    const pin = trustedSrcs[i];
    if (src.path !== pin.path) identityErrors.push(`PHASE2 ${ver} source[${i}]: path mismatch: expected ${pin.path}, got ${src.path}`);
    if (src.sha256 !== pin.sha256) identityErrors.push(`PHASE2 ${ver} source[${i}]: sha256 mismatch: expected ${pin.sha256}, got ${src.sha256}`);
    if (src.bytes !== pin.bytes) identityErrors.push(`PHASE2 ${ver} source[${i}]: bytes mismatch: expected ${pin.bytes}, got ${src.bytes}`);
    if (src.gitBlobSha !== pin.gitBlobSha) identityErrors.push(`PHASE2 ${ver} source[${i}]: gitBlobSha mismatch: expected ${pin.gitBlobSha}, got ${src.gitBlobSha}`);
    if (src.encoding !== pin.encoding) identityErrors.push(`PHASE2 ${ver} source[${i}]: encoding mismatch: expected ${pin.encoding}, got ${src.encoding}`);
  }
}

if (identityErrors.length > 0) {
  console.error(`FATAL [PHASE2]: Nested identity checks failed:\n${identityErrors.map(e => '  ' + e).join('\n')}`);
  process.exit(1);
}
console.log(`[PHASE2] Nested A v1/v2 source identities verified OK.\n`);

// ---------------------------------------------------------------------------
// PHASE 3 — SEMANTIC TESTS (40 total)
// ---------------------------------------------------------------------------

const results = {
  groups: {
    v1_valid: { total: 4, passed: 0, failed: 0, failures: [] },
    v1_invalid: { total: 8, passed: 0, failed: 0, failures: [] },
    v2_valid: { total: 7, passed: 0, failed: 0, failures: [] },
    v2_invalid: { total: 12, passed: 0, failed: 0, failures: [] },
    routing: { total: 3, passed: 0, failed: 0, failures: [] },
    causal_negatives: { total: 6, passed: 0, failed: 0, failures: [] },
  },
};

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function checkValid(group, label, policy, expectedDelays, expectedVersion) {
  try {
    const opts = expectedVersion !== undefined ? { expectedVersion } : {};
    const got = createSchedule(policy, opts);
    if (!arraysEqual(got, expectedDelays)) {
      results.groups[group].failed++;
      results.groups[group].failures.push(`FAIL [${label}]: expected delays ${JSON.stringify(expectedDelays)}, got ${JSON.stringify(got)}`);
    } else {
      results.groups[group].passed++;
    }
  } catch (e) {
    results.groups[group].failed++;
    results.groups[group].failures.push(`FAIL [${label}]: unexpected throw: ${e.message}`);
  }
}

function checkInvalid(group, label, policy, expectedVersion, expectedCodeFragment) {
  let opts = {};
  if (expectedVersion !== undefined) opts = { expectedVersion };
  try {
    const got = createSchedule(policy, opts);
    results.groups[group].failed++;
    results.groups[group].failures.push(`FAIL [${label}]: expected throw containing '${expectedCodeFragment}', but got result: ${JSON.stringify(got)}`);
  } catch (e) {
    // Must be PolicyValidationError and code/message must contain expectedCodeFragment
    if (!(e instanceof PolicyValidationError)) {
      results.groups[group].failed++;
      results.groups[group].failures.push(`FAIL [${label}]: expected PolicyValidationError, got ${e.constructor ? e.constructor.name : typeof e}: ${e.message}`);
      return;
    }
    const haystack = (e.code || '') + ' ' + (e.message || '');
    if (!haystack.includes(expectedCodeFragment)) {
      results.groups[group].failed++;
      results.groups[group].failures.push(`FAIL [${label}]: threw PolicyValidationError but code/message '${haystack.trim()}' does not contain expected fragment '${expectedCodeFragment}'`);
    } else {
      results.groups[group].passed++;
    }
  }
}

// --- Group A: v1 valid (4 checks) ---
const V1 = 'portable-retry-policy/v1';
const V2 = 'portable-retry-policy/v2';

checkValid('v1_valid', '3-attempts-base100-cap800',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800 },
  [100, 200], V1);

checkValid('v1_valid', '1-attempt-no-retries',
  { schemaVersion: V1, maxAttempts: 1, baseDelayMs: 100, maxDelayMs: 800 },
  [], V1);

checkValid('v1_valid', '5-attempts-base100-cap250',
  { schemaVersion: V1, maxAttempts: 5, baseDelayMs: 100, maxDelayMs: 250 },
  [100, 200, 250, 250], V1);

checkValid('v1_valid', 'zero-delay',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 0, maxDelayMs: 0 },
  [0, 0], V1);

// --- Group B: v1 invalid (8 checks) ---
checkInvalid('v1_invalid', 'fractional-maxAttempts',
  { schemaVersion: V1, maxAttempts: 2.5, baseDelayMs: 100, maxDelayMs: 800 },
  V1, 'NON_INTEGER:maxAttempts');

checkInvalid('v1_invalid', 'out-of-range-maxAttempts-zero',
  { schemaVersion: V1, maxAttempts: 0, baseDelayMs: 100, maxDelayMs: 800 },
  V1, 'OUT_OF_RANGE:maxAttempts');

checkInvalid('v1_invalid', 'out-of-range-maxAttempts-six',
  { schemaVersion: V1, maxAttempts: 6, baseDelayMs: 100, maxDelayMs: 800 },
  V1, 'OUT_OF_RANGE:maxAttempts');

checkInvalid('v1_invalid', 'out-of-range-baseDelayMs-negative',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: -1, maxDelayMs: 800 },
  V1, 'OUT_OF_RANGE:baseDelayMs');

checkInvalid('v1_invalid', 'out-of-range-maxDelayMs-over',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 60001 },
  V1, 'OUT_OF_RANGE:maxDelayMs');

checkInvalid('v1_invalid', 'missing-field',
  { maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800 },
  V1, 'VERSION_MISMATCH');

checkInvalid('v1_invalid', 'unknown-field',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800, retryOnStatus: [500, 503] },
  V1, 'UNKNOWN_FIELD');

checkInvalid('v1_invalid', 'cap-below-base',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 100 },
  V1, 'CAP_BELOW_BASE');

// --- Group C: v2 valid (7 checks) ---
checkValid('v2_valid', '3-attempts-base100-cap800',
  { schemaVersion: V2, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800 },
  [100, 200], V2);

checkValid('v2_valid', '1-attempt-no-retries',
  { schemaVersion: V2, maxAttempts: 1, baseDelayMs: 100, maxDelayMs: 800 },
  [], V2);

checkValid('v2_valid', '5-attempts-base100-cap250',
  { schemaVersion: V2, maxAttempts: 5, baseDelayMs: 100, maxDelayMs: 250 },
  [100, 200, 250, 250], V2);

checkValid('v2_valid', 'zero-delay',
  { schemaVersion: V2, maxAttempts: 3, baseDelayMs: 0, maxDelayMs: 0 },
  [0, 0], V2);

checkValid('v2_valid', '6-attempts-new-v2-bound-base100-cap250',
  { schemaVersion: V2, maxAttempts: 6, baseDelayMs: 100, maxDelayMs: 250 },
  [100, 200, 250, 250, 250], V2);

checkValid('v2_valid', '8-attempts-upper-bound-base100-cap250',
  { schemaVersion: V2, maxAttempts: 8, baseDelayMs: 100, maxDelayMs: 250 },
  [100, 200, 250, 250, 250, 250, 250], V2);

checkValid('v2_valid', '8-attempts-delay-upper-bound',
  { schemaVersion: V2, maxAttempts: 8, baseDelayMs: 60000, maxDelayMs: 60000 },
  [60000, 60000, 60000, 60000, 60000, 60000, 60000], V2);

// --- Group D: v2 invalid (12 checks) ---
checkInvalid('v2_invalid', 'fractional-maxAttempts',
  { schemaVersion: V2, maxAttempts: 2.5, baseDelayMs: 100, maxDelayMs: 800 },
  V2, 'NON_INTEGER:maxAttempts');

checkInvalid('v2_invalid', 'out-of-range-maxAttempts-zero',
  { schemaVersion: V2, maxAttempts: 0, baseDelayMs: 100, maxDelayMs: 800 },
  V2, 'OUT_OF_RANGE:maxAttempts');

checkInvalid('v2_invalid', 'out-of-range-maxAttempts-nine',
  { schemaVersion: V2, maxAttempts: 9, baseDelayMs: 100, maxDelayMs: 800 },
  V2, 'OUT_OF_RANGE:maxAttempts');

checkInvalid('v2_invalid', 'out-of-range-baseDelayMs-negative',
  { schemaVersion: V2, maxAttempts: 3, baseDelayMs: -1, maxDelayMs: 800 },
  V2, 'OUT_OF_RANGE:baseDelayMs');

checkInvalid('v2_invalid', 'out-of-range-maxDelayMs-over',
  { schemaVersion: V2, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 60001 },
  V2, 'OUT_OF_RANGE:maxDelayMs');

checkInvalid('v2_invalid', 'missing-field',
  { maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800 },
  V2, 'VERSION_MISMATCH');

checkInvalid('v2_invalid', 'unknown-field',
  { schemaVersion: V2, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800, retryOnStatus: [500, 503] },
  V2, 'UNKNOWN_FIELD');

checkInvalid('v2_invalid', 'cap-below-base',
  { schemaVersion: V2, maxAttempts: 3, baseDelayMs: 500, maxDelayMs: 100 },
  V2, 'CAP_BELOW_BASE');

checkInvalid('v2_invalid', 'fractional-baseDelayMs',
  { schemaVersion: V2, maxAttempts: 3, baseDelayMs: 100.5, maxDelayMs: 800 },
  V2, 'NON_INTEGER:baseDelayMs');

checkInvalid('v2_invalid', 'fractional-maxDelayMs',
  { schemaVersion: V2, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800.5 },
  V2, 'NON_INTEGER:maxDelayMs');

checkInvalid('v2_invalid', 'out-of-range-baseDelayMs-over',
  { schemaVersion: V2, maxAttempts: 3, baseDelayMs: 60001, maxDelayMs: 60000 },
  V2, 'OUT_OF_RANGE:baseDelayMs');

checkInvalid('v2_invalid', 'wrong-v1-version',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800 },
  V2, 'VERSION_MISMATCH');

// --- Group E: exact pinned-B default-version routing (3 checks) ---
checkInvalid('routing', 'v1-six-rejects',
  { schemaVersion: V1, maxAttempts: 6, baseDelayMs: 100, maxDelayMs: 800 },
  undefined, 'OUT_OF_RANGE:maxAttempts');
checkValid('routing', 'v2-six-returns',
  { schemaVersion: V2, maxAttempts: 6, baseDelayMs: 100, maxDelayMs: 250 },
  [100, 200, 250, 250, 250], undefined);
checkValid('routing', 'v2-eight-returns',
  { schemaVersion: V2, maxAttempts: 8, baseDelayMs: 100, maxDelayMs: 250 },
  [100, 200, 250, 250, 250, 250, 250], undefined);

// Child environments deliberately omit credentials, NODE_OPTIONS and NODE_PATH.
function childEnv(tempRoot, snapshotOverride) {
  const env = {};
  for (const key of ['PATH', 'LANG', 'LC_ALL', 'SYSTEMROOT']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  env.TMPDIR = tempRoot;
  if (snapshotOverride) env.CONSUMER_V2_SNAPSHOT_PATH = snapshotOverride;
  return env;
}
function childNode(args, tempRoot, snapshotOverride) {
  return spawnSync(process.execPath, args, {
    env: childEnv(tempRoot, snapshotOverride), cwd: tempRoot,
    shell: false, timeout: 15000, maxBuffer: 1024 * 1024, encoding: 'utf8',
  });
}

// --- Group F: exact six pinned-B snapshot-tamper scenarios ---
// These establish rejection at the immutable outer byte/digest boundary.
// They do not claim the corrupted bytes reached deeper identity/content checks.
function checkSnapshotTamper(label, bytes) {
  const dir = mkdtempSync(resolve(tmpdir(), 'return-a-snapshot-tamper-'));
  try {
    const altered = resolve(dir, 'producer-snapshots.json');
    writeFileSync(altered, bytes, { flag: 'wx', mode: 0o600 });
    const script = `import(${JSON.stringify(pathToFileURL(consumerV2Path).href)})
      .then(() => { console.log(JSON.stringify({accepted:true})); process.exitCode=2; })
      .catch(error => { console.log(JSON.stringify({name:error.name,code:error.code})); });`;
    const child = childNode(['--input-type=module', '--eval', script], dir, altered);
    let observed;
    try { observed = JSON.parse(child.stdout.trim()); } catch { observed = null; }
    const passed = !child.error && child.signal === null && child.status === 0
      && observed?.name === 'SnapshotIntegrityError'
      && ['SNAPSHOT_BYTES_MISMATCH', 'SNAPSHOT_DIGEST_MISMATCH'].includes(observed.code);
    const group = results.groups.causal_negatives;
    if (passed) group.passed++;
    else { group.failed++; group.failures.push(`FAIL [${label}]: actual B snapshot rejection not confirmed`); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
function mutatedSnapshot(change) {
  const copy = JSON.parse(snapshotBuf.toString('utf8'));
  change(copy);
  return Buffer.from(JSON.stringify(copy, null, 2));
}
checkSnapshotTamper('wrong-source-commit', mutatedSnapshot(x => { x.versions[0].commit = 'a'.repeat(40); }));
checkSnapshotTamper('changed-declared-digest', mutatedSnapshot(x => { x.versions[0].sources[0].sha256 = 'a'.repeat(64); }));
checkSnapshotTamper('changed-source-bytes', mutatedSnapshot(x => {
  const bytes = Buffer.from(x.versions[0].sources[0].content, 'base64'); bytes[10] ^= 1;
  x.versions[0].sources[0].content = bytes.toString('base64');
}));
checkSnapshotTamper('invalid-source-encoding', mutatedSnapshot(x => { x.versions[0].sources[0].encoding = 'hex'; }));
checkSnapshotTamper('invalid-snapshot-json', snapshotBuf.subarray(0, 100));
checkSnapshotTamper('same-version-source-substitution', mutatedSnapshot(x => {
  x.versions[0].sources[0].content = x.versions[0].sources[1].content;
}));

// Preserve the original two routing examples and six policy regressions separately.
// These eight checks do not inflate or substitute for the selected B40 set.
results.groups.additional_regressions = { total: 8, passed: 0, failed: 0, failures: [] };
checkValid('additional_regressions', 'v1-routed-correctly',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800 },
  [100, 200], undefined);
checkInvalid('additional_regressions', 'unknown-version-rejected',
  { schemaVersion: 'portable-retry-policy/v3', maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800 },
  undefined, 'UNSUPPORTED_VERSION');

// Retained six original policy-validation regressions (not selected snapshot-tamper coverage).
// 1. UNSUPPORTED_EXPECTED_VERSION
checkInvalid('additional_regressions', 'UNSUPPORTED_EXPECTED_VERSION',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800 },
  'portable-retry-policy/v99', 'UNSUPPORTED_EXPECTED_VERSION');

// 2. VERSION_MISMATCH: policy is v1 but expectedVersion is v2
checkInvalid('additional_regressions', 'VERSION_MISMATCH',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 100, maxDelayMs: 800 },
  V2, 'VERSION_MISMATCH');

// 3. MISSING_FIELD:maxDelayMs — policy passes version check but is missing maxDelayMs
checkInvalid('additional_regressions', 'MISSING_FIELD:maxDelayMs',
  { schemaVersion: V1, maxAttempts: 3, baseDelayMs: 100 },
  V1, 'MISSING_FIELD:maxDelayMs');

// 4. NON_INTEGER:maxAttempts
checkInvalid('additional_regressions', 'NON_INTEGER:maxAttempts',
  { schemaVersion: V2, maxAttempts: 2.5, baseDelayMs: 100, maxDelayMs: 800 },
  V2, 'NON_INTEGER:maxAttempts');

// 5. OUT_OF_RANGE:maxAttempts (v2: 9 exceeds upper bound 8)
checkInvalid('additional_regressions', 'OUT_OF_RANGE:maxAttempts',
  { schemaVersion: V2, maxAttempts: 9, baseDelayMs: 100, maxDelayMs: 800 },
  V2, 'OUT_OF_RANGE:maxAttempts');

// 6. INVALID_POLICY: null input
(function () {
  const group = 'additional_regressions';
  const label = 'INVALID_POLICY';
  const expectedCodeFragment = 'INVALID_POLICY';
  try {
    const got = createSchedule(null);
    results.groups[group].failed++;
    results.groups[group].failures.push(`FAIL [${label}]: expected throw containing '${expectedCodeFragment}', but got result: ${JSON.stringify(got)}`);
  } catch (e) {
    if (!(e instanceof PolicyValidationError)) {
      results.groups[group].failed++;
      results.groups[group].failures.push(`FAIL [${label}]: expected PolicyValidationError, got ${e.constructor ? e.constructor.name : typeof e}: ${e.message}`);
      return;
    }
    const haystack = (e.code || '') + ' ' + (e.message || '');
    if (!haystack.includes(expectedCodeFragment)) {
      results.groups[group].failed++;
      results.groups[group].failures.push(`FAIL [${label}]: threw PolicyValidationError but code/message '${haystack.trim()}' does not contain expected fragment '${expectedCodeFragment}'`);
    } else {
      results.groups[group].passed++;
    }
  }
})();

const additionalRegressions = results.groups.additional_regressions;
delete results.groups.additional_regressions;

// ---------------------------------------------------------------------------
// Compute semantic totals
// ---------------------------------------------------------------------------

let semanticPassed = 0;
let semanticFailed = 0;
for (const g of Object.values(results.groups)) {
  semanticPassed += g.passed;
  semanticFailed += g.failed;
}
const semanticTotal = 40;

// ---------------------------------------------------------------------------
// PHASE 4 — RAW-USE-ORDER PROBES (2 independent probes)
// Use disposable TEMP files; never modify originals.
// ---------------------------------------------------------------------------

const probeResults = {
  mutated_module: { passed: false, cause: '' },
  invalid_snapshot_json: { passed: false, cause: '' },
};

// Exercise the actual verifier in fresh child processes with disposable copies.
// No recursion: each altered input must terminate in Phase 0, before Phase 1.
function actualUseOrderProbe(kind) {
  const dir = mkdtempSync(resolve(tmpdir(), 'return-a-use-order-'));
  try {
    const verifier = resolve(dir, 'verify-roundtrip-v2.mjs');
    const module = resolve(dir, 'consumer-v2.mjs');
    const data = resolve(dir, 'producer-snapshots.json');
    const marker = resolve(dir, 'downstream-use.marker');
    copyFileSync(fileURLToPath(import.meta.url), verifier);
    copyFileSync(consumerV2Path, module);
    copyFileSync(snapshotPath, data);
    let args = [verifier];
    if (kind === 'module') {
      const markerCode = `\nprocess.getBuiltinModule('fs').writeFileSync(${JSON.stringify(marker)},'MODULE_USED'); throw new Error('PROBE_MODULE_USED');\n`;
      writeFileSync(module, Buffer.concat([consumerV2Buf, Buffer.from(markerCode)]));
    } else {
      const invalid = '!'.repeat(SNAPSHOT_TRUSTED_BYTES);
      writeFileSync(data, invalid);
      const preload = resolve(dir, 'observe-parse.mjs');
      writeFileSync(preload, `import {writeFileSync} from 'node:fs';
        const original=JSON.parse; JSON.parse=function(value,...args) {
          if(value===${JSON.stringify(invalid)}) writeFileSync(${JSON.stringify(marker)},'SNAPSHOT_PARSED');
          return original.call(this,value,...args);
        };`, { flag: 'wx', mode: 0o600 });
      args = ['--import', pathToFileURL(preload).href, verifier];
    }
    const child = childNode(args, dir);
    const output = (child.stdout || '') + (child.stderr || '');
    const passed = !child.error && child.signal === null && child.status === 1
      && output.includes('FATAL [PHASE0]') && !output.includes('[PHASE1]')
      && !existsSync(marker);
    return { passed, cause: passed ? 'Actual verifier rejected altered bytes in Phase 0 before downstream use.' : 'Actual verifier use-order boundary not confirmed.' };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
probeResults.mutated_module = actualUseOrderProbe('module');
probeResults.invalid_snapshot_json = actualUseOrderProbe('snapshot');
if (!readFileSync(consumerV2Path).equals(consumerV2Buf) || !readFileSync(snapshotPath).equals(snapshotBuf)) {
  probeResults.mutated_module = { passed:false, cause:'Original input bytes changed during qualification.' };
  probeResults.invalid_snapshot_json = { passed:false, cause:'Original input bytes changed during qualification.' };
}

// ---------------------------------------------------------------------------
// OUTPUT
// ---------------------------------------------------------------------------

// Print any failures
let anyFailure = false;

for (const [groupName, g] of Object.entries(results.groups)) {
  if (g.failures.length > 0) {
    for (const f of g.failures) {
      console.error(`  [${groupName}] ${f}`);
    }
    anyFailure = true;
  }
}

if (additionalRegressions.failed > 0) {
  for (const failure of additionalRegressions.failures) console.error(`  [additional_regressions] ${failure}`);
  anyFailure = true;
}

if (!probeResults.mutated_module.passed || !probeResults.invalid_snapshot_json.passed) {
  anyFailure = true;
}

// JSON summary
const summary = {
  groups: {},
  semantic_total: semanticTotal,
  semantic_passed: semanticPassed,
  semantic_failed: semanticFailed,
  additional_regressions: { total: 8, passed: additionalRegressions.passed, failed: additionalRegressions.failed },
  raw_use_order_probes: {
    mutated_module: { passed: probeResults.mutated_module.passed, cause: probeResults.mutated_module.cause },
    invalid_snapshot_json: { passed: probeResults.invalid_snapshot_json.passed, cause: probeResults.invalid_snapshot_json.cause },
  },
};

for (const [k, g] of Object.entries(results.groups)) {
  summary.groups[k] = { total: g.total, passed: g.passed, failed: g.failed };
}

console.log(JSON.stringify(summary, null, 2));

// Summary line
const probesPassed = probeResults.mutated_module.passed && probeResults.invalid_snapshot_json.passed;
const extrasPassed = additionalRegressions.passed === 8 && additionalRegressions.failed === 0;
if (semanticFailed === 0 && probesPassed && extrasPassed) {
  console.log(`\nALL CHECKS PASSED: ${semanticPassed}/${semanticTotal} selected checks passed, 8/8 retained regressions passed, both raw-use-order probes passed.`);
  process.exit(0);
} else {
  console.log(`\nFAILURES DETECTED: semantic ${semanticPassed}/${semanticTotal} passed (${semanticFailed} failed); retained regressions ${additionalRegressions.passed}/8 passed; probes: mutated_module=${probeResults.mutated_module.passed}, invalid_snapshot_json=${probeResults.invalid_snapshot_json.passed}`);
  process.exit(1);
}
