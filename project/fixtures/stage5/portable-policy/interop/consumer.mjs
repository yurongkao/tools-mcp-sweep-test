/**
 * Stage 7 Consumer — portable-retry-policy/v1
 *
 * Consumes the immutable producer contract pinned at:
 *   repository: yurongkao/tools-mcp-sweep-test
 *   commit:     e73a2401b7afaad5d09e1e15d69068f3298c1ec9
 *
 * Uses Node built-ins only. No external dependencies.
 */

import { createHash } from 'node:crypto';

export const REQUIRED_FIELDS = ['schemaVersion', 'maxAttempts', 'baseDelayMs', 'maxDelayMs'];
const SCHEMA_VERSION = 'portable-retry-policy/v1';

// ---------------------------------------------------------------------------
// Trusted identity pins — hardcoded, never derived from snapshot metadata.
// These are the canonical values authorised by the task contract.
// ---------------------------------------------------------------------------
export const TRUSTED_REPOSITORY = 'yurongkao/tools-mcp-sweep-test';
export const TRUSTED_COMMIT     = 'e73a2401b7afaad5d09e1e15d69068f3298c1ec9';

// Per-source trusted pins (indexed by source position in the snapshot).
export const TRUSTED_SOURCES = [
  {
    path:       'project/contracts/portable-retry-policy/v1/schema.json',
    gitBlobSha: 'cdef60244359ae5feddfeb3da7026097035fdca9',
    sha256:     'e813021add5b1f23783d7c40ea0a5019330dbc2d096e3b3941f36a2a8ab787a2',
    bytes:      1009,
  },
  {
    path:       'project/contracts/portable-retry-policy/v1/conformance-vectors.json',
    gitBlobSha: 'ffd7447d978623562278bfbb95afd00b4bb62443',
    sha256:     '58c307c087ca5eee38d2d8d81225405f6e8d0bcb4666c52cd5825d7e742affa7',
    bytes:      2716,
  },
];

/**
 * createschedule(policy)
 *
 * Validates a portable-retry-policy/v1 object and returns the numeric
 * exponential-backoff delay array for retries.
 *
 * Rules:
 *   - Exactly the four required fields; no missing, no extra.
 *   - schemaVersion must equal 'portable-retry-policy/v1'.
 *   - maxAttempts: integer 1..5 (including the initial attempt).
 *   - baseDelayMs: integer 0..60000.
 *   - maxDelayMs:  integer 0..60000; must be >= baseDelayMs.
 *   - For retry index i = 1 .. maxAttempts-1:
 *       delay[i-1] = Math.min(maxDelayMs, baseDelayMs * 2^(i-1))
 *   - maxAttempts=1 returns [].
 *
 * @param {object} policy
 * @returns {number[]}
 * @throws {TypeError|RangeError}
 */
export function createschedule(policy) {
  // Reject null, arrays, and non-objects
  if (policy === null || typeof policy !== 'object' || Array.isArray(policy)) {
    throw new TypeError('policy must be a plain object');
  }

  // Check own keys: must be exactly the four required fields
  const ownKeys = Object.keys(policy);
  if (ownKeys.length !== REQUIRED_FIELDS.length) {
    throw new TypeError(
      `policy must have exactly ${REQUIRED_FIELDS.length} own fields; got ${ownKeys.length}`
    );
  }
  for (const field of REQUIRED_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(policy, field)) {
      throw new TypeError(`policy is missing required field: ${field}`);
    }
  }
  for (const key of ownKeys) {
    if (!REQUIRED_FIELDS.includes(key)) {
      throw new TypeError(`policy has unknown field: ${key}`);
    }
  }

  // Check schemaVersion
  if (policy.schemaVersion !== SCHEMA_VERSION) {
    throw new TypeError(
      `policy.schemaVersion must be '${SCHEMA_VERSION}'; got '${policy.schemaVersion}'`
    );
  }

  // Check numeric fields are integers (rejects fractions, NaN, non-numbers)
  for (const field of ['maxAttempts', 'baseDelayMs', 'maxDelayMs']) {
    const val = policy[field];
    if (typeof val !== 'number' || !Number.isInteger(val)) {
      throw new TypeError(`policy.${field} must be an integer; got ${val}`);
    }
  }

  // Range checks
  if (policy.maxAttempts < 1 || policy.maxAttempts > 5) {
    throw new RangeError(
      `policy.maxAttempts must be 1..5; got ${policy.maxAttempts}`
    );
  }
  if (policy.baseDelayMs < 0 || policy.baseDelayMs > 60000) {
    throw new RangeError(
      `policy.baseDelayMs must be 0..60000; got ${policy.baseDelayMs}`
    );
  }
  if (policy.maxDelayMs < 0 || policy.maxDelayMs > 60000) {
    throw new RangeError(
      `policy.maxDelayMs must be 0..60000; got ${policy.maxDelayMs}`
    );
  }

  // Cross-field: cap must be >= base
  if (policy.maxDelayMs < policy.baseDelayMs) {
    throw new RangeError(
      `policy.maxDelayMs (${policy.maxDelayMs}) must be >= policy.baseDelayMs (${policy.baseDelayMs})`
    );
  }

  // Build retry delay schedule
  const delays = [];
  for (let i = 1; i <= policy.maxAttempts - 1; i++) {
    const delay = Math.min(policy.maxDelayMs, policy.baseDelayMs * Math.pow(2, i - 1));
    delays.push(delay);
  }
  return delays;
}

/**
 * validateSnapshot(snapshot)
 *
 * Validates a parsed producer snapshot object against hardcoded trusted identity
 * pins (TRUSTED_REPOSITORY, TRUSTED_COMMIT, TRUSTED_SOURCES).  The validator
 * never trusts the snapshot's own metadata fields as a source of pin values.
 *
 * Checks performed in order:
 *   1. snapshot.schemaVersion === 'dmops-stage7-producer-snapshot/v1'
 *   2. snapshot.repository    === TRUSTED_REPOSITORY          (BAD_REPOSITORY)
 *   3. snapshot.commit        === TRUSTED_COMMIT              (BAD_COMMIT)
 *   4. snapshot.sources.length === TRUSTED_SOURCES.length     (BAD_SOURCE_COUNT)
 *   For each source i:
 *   5.  sources[i].path       === trusted path                (BAD_PATH)
 *   6.  sources[i].encoding   === 'base64'                    (BAD_ENCODING)
 *   7.  sources[i].gitBlobSha === trusted gitBlobSha pin      (BAD_DECLARED_GIT_BLOB_SHA)
 *   8.  sources[i].sha256     === trusted sha256 pin          (BAD_DECLARED_SHA256)
 *   9.  sources[i].bytes      === trusted bytes pin           (BAD_DECLARED_BYTES)
 *   10. decoded byte length   === declared .bytes             (BAD_BYTE_LENGTH)
 *   11. computed SHA-256      === trusted sha256 pin          (BAD_SHA256)
 *   12. computed Git blob SHA-1 (header+NUL+decoded bytes)
 *                             === trusted gitBlobSha pin      (BAD_GIT_BLOB_SHA)
 *
 * @param {object} snapshot   - Parsed producer-snapshot.json object
 * @throws {Error} with a .code property if any check fails
 */
export function validateSnapshot(snapshot) {
  // 1. schemaVersion
  const EXPECTED_SCHEMA = 'dmops-stage7-producer-snapshot/v1';
  if (snapshot.schemaVersion !== EXPECTED_SCHEMA) {
    const err = new Error(
      `BAD_SCHEMA_VERSION: expected '${EXPECTED_SCHEMA}', got '${snapshot.schemaVersion}'`
    );
    err.code = 'BAD_SCHEMA_VERSION';
    throw err;
  }

  // 2. repository vs trusted pin
  if (snapshot.repository !== TRUSTED_REPOSITORY) {
    const err = new Error(
      `BAD_REPOSITORY: expected '${TRUSTED_REPOSITORY}', got '${snapshot.repository}'`
    );
    err.code = 'BAD_REPOSITORY';
    throw err;
  }

  // 3. commit vs trusted pin
  if (snapshot.commit !== TRUSTED_COMMIT) {
    const err = new Error(
      `BAD_COMMIT: expected '${TRUSTED_COMMIT}', got '${snapshot.commit}'`
    );
    err.code = 'BAD_COMMIT';
    throw err;
  }

  // 4. sources array length
  if (!Array.isArray(snapshot.sources) || snapshot.sources.length !== TRUSTED_SOURCES.length) {
    const actual = Array.isArray(snapshot.sources) ? snapshot.sources.length : 'none';
    const err = new Error(
      `BAD_SOURCE_COUNT: expected ${TRUSTED_SOURCES.length} sources, got ${actual}`
    );
    err.code = 'BAD_SOURCE_COUNT';
    throw err;
  }

  for (let idx = 0; idx < TRUSTED_SOURCES.length; idx++) {
    const trusted = TRUSTED_SOURCES[idx];
    const src = snapshot.sources[idx];

    // 5. path
    if (src.path !== trusted.path) {
      const err = new Error(
        `BAD_PATH: sources[${idx}].path expected '${trusted.path}', got '${src.path}'`
      );
      err.code = 'BAD_PATH';
      throw err;
    }

    // 6. encoding
    if (src.encoding !== 'base64') {
      const err = new Error(
        `BAD_ENCODING: sources[${idx}].encoding must be 'base64'; got '${src.encoding}'`
      );
      err.code = 'BAD_ENCODING';
      throw err;
    }

    // 7. declared gitBlobSha vs trusted pin
    if (src.gitBlobSha !== trusted.gitBlobSha) {
      const err = new Error(
        `BAD_DECLARED_GIT_BLOB_SHA: sources[${idx}].gitBlobSha expected '${trusted.gitBlobSha}', got '${src.gitBlobSha}'`
      );
      err.code = 'BAD_DECLARED_GIT_BLOB_SHA';
      throw err;
    }

    // 8. declared sha256 vs trusted pin
    if (src.sha256 !== trusted.sha256) {
      const err = new Error(
        `BAD_DECLARED_SHA256: sources[${idx}].sha256 expected '${trusted.sha256}', got '${src.sha256}'`
      );
      err.code = 'BAD_DECLARED_SHA256';
      throw err;
    }

    // 9. declared bytes vs trusted pin
    if (src.bytes !== trusted.bytes) {
      const err = new Error(
        `BAD_DECLARED_BYTES: sources[${idx}].bytes expected ${trusted.bytes}, got ${src.bytes}`
      );
      err.code = 'BAD_DECLARED_BYTES';
      throw err;
    }

    // Decode the base64 content
    const decoded = Buffer.from(src.content, 'base64');

    // 10. decoded byte length vs declared .bytes (which we already verified equals trusted pin)
    if (decoded.length !== trusted.bytes) {
      const err = new Error(
        `BAD_BYTE_LENGTH: sources[${idx}] decoded length expected ${trusted.bytes}, got ${decoded.length}`
      );
      err.code = 'BAD_BYTE_LENGTH';
      throw err;
    }

    // 11. computed SHA-256 of decoded bytes vs trusted sha256 pin
    const computedSha256 = createHash('sha256').update(decoded).digest('hex');
    if (computedSha256 !== trusted.sha256) {
      const err = new Error(
        `BAD_SHA256: sources[${idx}] computed sha256 '${computedSha256}' does not match trusted pin '${trusted.sha256}'`
      );
      err.code = 'BAD_SHA256';
      throw err;
    }

    // 12. Compute Git blob SHA-1: "blob <byte-length>\0" + decoded bytes
    //     This matches the format Git uses when hashing blob objects.
    const header = Buffer.from(`blob ${decoded.length}\0`, 'utf8');
    const computedGitBlobSha = createHash('sha1')
      .update(header)
      .update(decoded)
      .digest('hex');
    if (computedGitBlobSha !== trusted.gitBlobSha) {
      const err = new Error(
        `BAD_GIT_BLOB_SHA: sources[${idx}] computed git blob sha1 '${computedGitBlobSha}' does not match trusted pin '${trusted.gitBlobSha}'`
      );
      err.code = 'BAD_GIT_BLOB_SHA';
      throw err;
    }
  }
}
