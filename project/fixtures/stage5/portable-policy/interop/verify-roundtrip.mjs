/**
 * verify-roundtrip.mjs
 *
 * Stage 7 A→B→A interoperability verifier.
 *
 * Checks the accepted consumer-B implementation against the pinned producer-A
 * contracts. Uses Node built-ins only. No external dependencies.
 *
 * Run from repository root:
 *   node project/fixtures/stage5/portable-policy/interop/verify-roundtrip.mjs
 *
 * Or if working directory is already project/:
 *   node fixtures/stage5/portable-policy/interop/verify-roundtrip.mjs
 *
 * Early-stop boundary (verify-before-use):
 *   Before dynamically importing consumer.mjs, the verifier checks its byte
 *   count, SHA-256, and Git blob SHA-1 against the hardcoded pins. Any mismatch
 *   causes an immediate process.exit(1) — the module is never imported.
 *   Before JSON.parse of producer-snapshot.json, the same three checks are
 *   performed on the snapshot buffer. Any mismatch causes an immediate
 *   process.exit(1) — the JSON is never parsed.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// CONSTANTS — Level-B FILE pins (hardcoded, never read from files)
// ---------------------------------------------------------------------------
const CONSUMER_MJS_BYTES    = 10283;
const CONSUMER_MJS_SHA256   = '14ef3b2ea47396e6c7262e8e6553f19d70c741e336b5127d09dc9626f7c2c900';
const CONSUMER_MJS_GIT_BLOB = 'cf9ef5938e6a33ff2e42c6b54ec66d541d004343';

const SNAPSHOT_BYTES    = 5773;
const SNAPSHOT_SHA256   = '9782ed802549e9fdcd311d79e6f948e02331bb74627097ce1bbfdb22679c1408';
const SNAPSHOT_GIT_BLOB = '8700120b942c2f46fbe09b02d4a69f3a6abcd488';

// A/B provenance identity
const PRODUCER_A_REPOSITORY = 'yurongkao/tools-mcp-sweep-test';
const PRODUCER_A_COMMIT     = 'e73a2401b7afaad5d09e1e15d69068f3298c1ec9';
const CONSUMER_B_REPOSITORY = 'yurongkao/dandela-dmops-stage7-consumer';
const CONSUMER_B_COMMIT     = 'f032c54dc5fe756862a4c3af89d9ca69c9ac0cd5';

// Level-A EMBEDDED SOURCE pins (hardcoded, NOT derived from snapshot file)
const EMBEDDED_SOURCES = [
  {
    path:       'project/contracts/portable-retry-policy/v1/schema.json',
    bytes:      1009,
    sha256:     'e813021add5b1f23783d7c40ea0a5019330dbc2d096e3b3941f36a2a8ab787a2',
    gitBlobSha: 'cdef60244359ae5feddfeb3da7026097035fdca9',
  },
  {
    path:       'project/contracts/portable-retry-policy/v1/conformance-vectors.json',
    bytes:      2716,
    sha256:     '58c307c087ca5eee38d2d8d81225405f6e8d0bcb4666c52cd5825d7e742affa7',
    gitBlobSha: 'ffd7447d978623562278bfbb95afd00b4bb62443',
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function computeSha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function computeGitBlobSha1(buf) {
  const header = Buffer.from(`blob ${buf.length}\0`, 'utf8');
  return createHash('sha1')
    .update(header)
    .update(buf)
    .digest('hex');
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

// ---------------------------------------------------------------------------
// Test harness (collect-all-failures — never short-circuit)
// ---------------------------------------------------------------------------
let failCount = 0;
const failures = [];

function pass(label) {
  // silent pass
}

function fail(label, reason) {
  failCount++;
  failures.push(`  FAIL [${label}]: ${reason}`);
  console.error(`  FAIL [${label}]: ${reason}`);
}

function check(label, condition, reason) {
  if (!condition) {
    fail(label, reason);
  }
}

/**
 * expectCode: call validateSnapshot(tampered); require specific error.code.
 * Returns true on expected rejection, false on failure.
 */
function expectCode(validateSnapshot, tampered, expectedCode, label) {
  try {
    validateSnapshot(tampered);
    fail(label, `expected throw with code '${expectedCode}' but validateSnapshot returned normally`);
  } catch (err) {
    if (err.code === expectedCode) {
      pass(label);
    } else {
      fail(label, `expected error.code '${expectedCode}', got '${err.code}' (message: ${err.message})`);
    }
  }
}

// ---------------------------------------------------------------------------
// Resolve __dirname
// ---------------------------------------------------------------------------
const __filename = fileURLToPath(import.meta.url);
const __dirname  = dirname(__filename);

// ---------------------------------------------------------------------------
// IDENTITY GROUP — Level-B file integrity pre-checks (early-stop boundary)
// ---------------------------------------------------------------------------

// Read consumer.mjs bytes
const consumerBuf = readFileSync(join(__dirname, 'consumer.mjs'));

// Early-stop pre-check: consumer.mjs must match all three pinned identity values
// before the module is imported. Any mismatch terminates immediately nonzero.
if (consumerBuf.length !== CONSUMER_MJS_BYTES) {
  process.stderr.write(
    `PRECHECK FAIL: consumer.mjs byte count expected ${CONSUMER_MJS_BYTES}, got ${consumerBuf.length}\n`
  );
  process.exit(1);
}
{
  const actual = computeSha256(consumerBuf);
  if (actual !== CONSUMER_MJS_SHA256) {
    process.stderr.write(
      `PRECHECK FAIL: consumer.mjs SHA-256 expected ${CONSUMER_MJS_SHA256}, got ${actual}\n`
    );
    process.exit(1);
  }
}
{
  const actual = computeGitBlobSha1(consumerBuf);
  if (actual !== CONSUMER_MJS_GIT_BLOB) {
    process.stderr.write(
      `PRECHECK FAIL: consumer.mjs Git blob SHA-1 expected ${CONSUMER_MJS_GIT_BLOB}, got ${actual}\n`
    );
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Dynamically import consumer module (after file integrity pre-checks passed)
// ---------------------------------------------------------------------------
const { createschedule, validateSnapshot } = await import('./consumer.mjs');

// Read producer-snapshot.json bytes
const snapshotBuf = readFileSync(join(__dirname, 'producer-snapshot.json'));

// Early-stop pre-check: producer-snapshot.json must match all three pinned
// identity values before the JSON is parsed. Any mismatch terminates immediately nonzero.
if (snapshotBuf.length !== SNAPSHOT_BYTES) {
  process.stderr.write(
    `PRECHECK FAIL: producer-snapshot.json byte count expected ${SNAPSHOT_BYTES}, got ${snapshotBuf.length}\n`
  );
  process.exit(1);
}
{
  const actual = computeSha256(snapshotBuf);
  if (actual !== SNAPSHOT_SHA256) {
    process.stderr.write(
      `PRECHECK FAIL: producer-snapshot.json SHA-256 expected ${SNAPSHOT_SHA256}, got ${actual}\n`
    );
    process.exit(1);
  }
}
{
  const actual = computeGitBlobSha1(snapshotBuf);
  if (actual !== SNAPSHOT_GIT_BLOB) {
    process.stderr.write(
      `PRECHECK FAIL: producer-snapshot.json Git blob SHA-1 expected ${SNAPSHOT_GIT_BLOB}, got ${actual}\n`
    );
    process.exit(1);
  }
}

// ---------------------------------------------------------------------------
// Parse snapshot (only reached after all pre-checks pass)
// ---------------------------------------------------------------------------
const snapshot = JSON.parse(snapshotBuf.toString('utf8'));

// ---------------------------------------------------------------------------
// IDENTITY: Snapshot validation via module's validateSnapshot
// (verifies repository===PRODUCER_A_REPOSITORY and commit===PRODUCER_A_COMMIT
//  through the module's own hardcoded trusted pins)
// ---------------------------------------------------------------------------
try {
  validateSnapshot(snapshot);
  pass('identity/validateSnapshot(original)');
} catch (err) {
  fail('identity/validateSnapshot(original)', `unexpected throw: ${err.message}`);
}

// ---------------------------------------------------------------------------
// IDENTITY: Level-A embedded source cross-checks
// (hardcoded pins, NOT the 5773-byte snapshot file hash)
// ---------------------------------------------------------------------------
for (let idx = 0; idx < EMBEDDED_SOURCES.length; idx++) {
  const pin = EMBEDDED_SOURCES[idx];
  const decoded = Buffer.from(snapshot.sources[idx].content, 'base64');

  check(
    `identity/embedded[${idx}]:bytes (${pin.path})`,
    decoded.length === pin.bytes,
    `expected ${pin.bytes} bytes, got ${decoded.length}`
  );

  check(
    `identity/embedded[${idx}]:sha256 (${pin.path})`,
    computeSha256(decoded) === pin.sha256,
    `sha256 mismatch: got ${computeSha256(decoded)}`
  );

  check(
    `identity/embedded[${idx}]:gitblob (${pin.path})`,
    computeGitBlobSha1(decoded) === pin.gitBlobSha,
    `git blob sha1 mismatch: got ${computeGitBlobSha1(decoded)}`
  );
}

// ---------------------------------------------------------------------------
// VALID PRODUCER VECTORS (valid=4)
// ---------------------------------------------------------------------------
const vectorsDecoded = Buffer.from(snapshot.sources[1].content, 'base64');
const vectors = JSON.parse(vectorsDecoded.toString('utf8'));

let validCount = 0;
for (const entry of vectors.valid) {
  validCount++;
  const label = `valid/${entry.label}`;
  try {
    const result = createschedule(entry.policy);
    check(
      label,
      JSON.stringify(result) === JSON.stringify(entry.expectedDelays),
      `expected ${JSON.stringify(entry.expectedDelays)}, got ${JSON.stringify(result)}`
    );
  } catch (err) {
    fail(label, `unexpected throw: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// INVALID PRODUCER VECTORS (invalid=8)
// ---------------------------------------------------------------------------
let invalidCount = 0;
for (const entry of vectors.invalid) {
  invalidCount++;
  const label = `invalid/${entry.label}`;
  let threw = false;
  try {
    createschedule(entry.policy);
  } catch (err) {
    threw = true;
  }
  check(label, threw, 'expected createschedule to throw but it returned normally');
}

// ---------------------------------------------------------------------------
// ADDITIONAL POLICY CASES (additional=3)
// ---------------------------------------------------------------------------

// Case A: wrong schemaVersion
{
  const label = 'additional/wrong-schemaVersion';
  let threw = false;
  try {
    createschedule({ schemaVersion: 'portable-retry-policy/v2', maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0 });
  } catch (err) {
    threw = true;
  }
  check(label, threw, 'expected throw for wrong schemaVersion but returned normally');
}

// Case B: fractional baseDelayMs
{
  const label = 'additional/fractional-baseDelayMs';
  let threw = false;
  try {
    createschedule({ schemaVersion: 'portable-retry-policy/v1', maxAttempts: 2, baseDelayMs: 0.5, maxDelayMs: 100 });
  } catch (err) {
    threw = true;
  }
  check(label, threw, 'expected throw for fractional baseDelayMs but returned normally');
}

// Case C: fractional maxDelayMs
{
  const label = 'additional/fractional-maxDelayMs';
  let threw = false;
  try {
    createschedule({ schemaVersion: 'portable-retry-policy/v1', maxAttempts: 2, baseDelayMs: 0, maxDelayMs: 100.5 });
  } catch (err) {
    threw = true;
  }
  check(label, threw, 'expected throw for fractional maxDelayMs but returned normally');
}

// ---------------------------------------------------------------------------
// TAMPER CASES (tamper=6) — in-memory clones only, never edit retained files
// ---------------------------------------------------------------------------

// T1: XOR first decoded schema payload byte with 0x01; re-encode valid base64; keep ALL metadata
{
  const clone = deepClone(snapshot);
  const decoded = Buffer.from(clone.sources[0].content, 'base64');
  const tampered = Buffer.from(decoded);
  tampered[0] ^= 0x01;
  clone.sources[0].content = tampered.toString('base64');
  // sha256, bytes, gitBlobSha, path, encoding are ALL kept unchanged in clone
  expectCode(validateSnapshot, clone, 'BAD_SHA256', 'tamper/T1-xor-payload-byte');
}

// T2: repository-only substitution
{
  const clone = deepClone(snapshot);
  clone.repository = 'yurongkao/fake-repo';
  expectCode(validateSnapshot, clone, 'BAD_REPOSITORY', 'tamper/T2-repository-substitution');
}

// T3: commit-only substitution
{
  const clone = deepClone(snapshot);
  clone.commit = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  expectCode(validateSnapshot, clone, 'BAD_COMMIT', 'tamper/T3-commit-substitution');
}

// T4: declared source[0].sha256-only substitution
{
  const clone = deepClone(snapshot);
  clone.sources[0].sha256 = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  expectCode(validateSnapshot, clone, 'BAD_DECLARED_SHA256', 'tamper/T4-declared-sha256-substitution');
}

// T5: declared source[0].bytes-only substitution
{
  const clone = deepClone(snapshot);
  clone.sources[0].bytes = 1;
  expectCode(validateSnapshot, clone, 'BAD_DECLARED_BYTES', 'tamper/T5-declared-bytes-substitution');
}

// T6: declared source[0].gitBlobSha-only substitution
{
  const clone = deepClone(snapshot);
  clone.sources[0].gitBlobSha = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
  expectCode(validateSnapshot, clone, 'BAD_DECLARED_GIT_BLOB_SHA', 'tamper/T6-declared-gitBlobSha-substitution');
}

// ---------------------------------------------------------------------------
// SUMMARY
// ---------------------------------------------------------------------------
console.log('');
console.log('=== Stage 7 A→B→A Interoperability Roundtrip ===');
console.log('');
console.log(`Producer-A commit:  ${PRODUCER_A_COMMIT} (${PRODUCER_A_REPOSITORY})`);
console.log(`Consumer-B commit:  ${CONSUMER_B_COMMIT} (${CONSUMER_B_REPOSITORY})`);
console.log('');
console.log(`consumer.mjs  sha256: ${CONSUMER_MJS_SHA256}  blob: ${CONSUMER_MJS_GIT_BLOB}`);
console.log(`snapshot      sha256: ${SNAPSHOT_SHA256}  blob: ${SNAPSHOT_GIT_BLOB}`);
console.log('');
console.log(`Checks: identity=1 valid=${validCount} invalid=${invalidCount} additional=3 tamper=6 total=22`);
console.log(`Failed: ${failCount}`);
console.log(`Result: ${failCount === 0 ? 'PASS' : 'FAIL'}`);

if (failures.length > 0) {
  console.log('');
  console.log('Failures:');
  for (const f of failures) {
    console.log(f);
  }
}

process.exit(failCount > 0 ? 1 : 0);
