/**
 * consumer-v2.mjs
 * Version-aware consumer for portable-retry-policy/v1 and /v2.
 * Validates pinned snapshot bytes BEFORE parsing/evaluation.
 * Frozen trusted pins are hardcoded constants; never read from the untrusted snapshot.
 */

import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

// ---------------------------------------------------------------------------
// Custom error classes
// ---------------------------------------------------------------------------

export class SnapshotIntegrityError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'SnapshotIntegrityError';
    this.code = code;
  }
}

export class PolicyValidationError extends Error {
  constructor(code, detail) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'PolicyValidationError';
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// FROZEN TRUSTED PINS — authoritative constants, never read from snapshot
// ---------------------------------------------------------------------------

const SNAPSHOT_TRUSTED_SHA256 = 'ecd413441e533babd1cdf6e5c823c90b008cf7358a0ec60bdc1a1e05cdbdcdea';
const SNAPSHOT_TRUSTED_BYTES = 14595;

// Per-version trusted repository/commit pins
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

// Per-version trusted source pins (ordered, by position in the sources array)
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

// ---------------------------------------------------------------------------
// SHA-256 helper
// ---------------------------------------------------------------------------

function sha256hex(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

// ---------------------------------------------------------------------------
// Snapshot validation (runs once at module load)
// ---------------------------------------------------------------------------

function validateSnapshot(snapshotPath) {
  // Step 1: Read raw bytes
  const buf = readFileSync(snapshotPath);

  // Step 2: Byte-length check (BEFORE parse)
  if (buf.length !== SNAPSHOT_TRUSTED_BYTES) {
    throw new SnapshotIntegrityError(
      'SNAPSHOT_BYTES_MISMATCH',
      `expected ${SNAPSHOT_TRUSTED_BYTES} bytes, got ${buf.length}`
    );
  }

  // Step 3: SHA-256 digest check (BEFORE parse)
  const digest = sha256hex(buf);
  if (digest !== SNAPSHOT_TRUSTED_SHA256) {
    throw new SnapshotIntegrityError(
      'SNAPSHOT_DIGEST_MISMATCH',
      `expected ${SNAPSHOT_TRUSTED_SHA256}, got ${digest}`
    );
  }

  // Step 4: JSON parse
  let snapshot;
  try {
    snapshot = JSON.parse(buf.toString('utf8'));
  } catch (e) {
    throw new SnapshotIntegrityError('SNAPSHOT_JSON_INVALID', e.message);
  }

  // Step 5 & 6 & 7: Per-version identity and source-content checks
  const versions = snapshot.versions;
  if (!Array.isArray(versions)) {
    throw new SnapshotIntegrityError('SNAPSHOT_IDENTITY_MISMATCH', 'versions is not an array');
  }

  for (const versionEntry of versions) {
    const ver = versionEntry.schemaVersion;
    const trustedId = TRUSTED_IDENTITY[ver];
    const trustedSrcs = TRUSTED_SOURCES[ver];

    if (!trustedId || !trustedSrcs) {
      throw new SnapshotIntegrityError(
        'SNAPSHOT_IDENTITY_MISMATCH',
        `unknown schemaVersion in snapshot: ${ver}`
      );
    }

    // Check repository
    if (versionEntry.repository !== trustedId.repository) {
      throw new SnapshotIntegrityError(
        'SNAPSHOT_IDENTITY_MISMATCH',
        `version ${ver}: repository mismatch: expected ${trustedId.repository}, got ${versionEntry.repository}`
      );
    }

    // Check commit
    if (versionEntry.commit !== trustedId.commit) {
      throw new SnapshotIntegrityError(
        'SNAPSHOT_IDENTITY_MISMATCH',
        `version ${ver}: commit mismatch: expected ${trustedId.commit}, got ${versionEntry.commit}`
      );
    }

    const sources = versionEntry.sources;
    if (!Array.isArray(sources) || sources.length !== trustedSrcs.length) {
      throw new SnapshotIntegrityError(
        'SNAPSHOT_IDENTITY_MISMATCH',
        `version ${ver}: source count mismatch`
      );
    }

    for (let i = 0; i < trustedSrcs.length; i++) {
      const src = sources[i];
      const pin = trustedSrcs[i];

      // Check identity fields
      if (src.path !== pin.path) {
        throw new SnapshotIntegrityError(
          'SNAPSHOT_IDENTITY_MISMATCH',
          `version ${ver} source[${i}]: path mismatch: expected ${pin.path}, got ${src.path}`
        );
      }
      if (src.sha256 !== pin.sha256) {
        throw new SnapshotIntegrityError(
          'SNAPSHOT_IDENTITY_MISMATCH',
          `version ${ver} source[${i}]: declared sha256 mismatch: expected ${pin.sha256}, got ${src.sha256}`
        );
      }
      if (src.bytes !== pin.bytes) {
        throw new SnapshotIntegrityError(
          'SNAPSHOT_IDENTITY_MISMATCH',
          `version ${ver} source[${i}]: declared bytes mismatch: expected ${pin.bytes}, got ${src.bytes}`
        );
      }
      if (src.gitBlobSha !== pin.gitBlobSha) {
        throw new SnapshotIntegrityError(
          'SNAPSHOT_IDENTITY_MISMATCH',
          `version ${ver} source[${i}]: gitBlobSha mismatch: expected ${pin.gitBlobSha}, got ${src.gitBlobSha}`
        );
      }

      // Step 7: Check encoding BEFORE attempting decode
      if (src.encoding !== 'base64') {
        throw new SnapshotIntegrityError(
          'SNAPSHOT_ENCODING_INVALID',
          `version ${ver} source[${i}]: encoding must be 'base64', got '${src.encoding}'`
        );
      }

      if (src.encoding !== pin.encoding) {
        throw new SnapshotIntegrityError(
          'SNAPSHOT_IDENTITY_MISMATCH',
          `version ${ver} source[${i}]: encoding mismatch: expected ${pin.encoding}, got ${src.encoding}`
        );
      }

      // Step 6: Decode and check source bytes/digest BEFORE any further use
      const decoded = Buffer.from(src.content, 'base64');

      if (decoded.length !== pin.bytes) {
        throw new SnapshotIntegrityError(
          'SNAPSHOT_SOURCE_BYTES_MISMATCH',
          `version ${ver} source[${i}]: decoded byte length mismatch: expected ${pin.bytes}, got ${decoded.length}`
        );
      }

      const srcDigest = sha256hex(decoded);
      if (srcDigest !== pin.sha256) {
        throw new SnapshotIntegrityError(
          'SNAPSHOT_SOURCE_DIGEST_MISMATCH',
          `version ${ver} source[${i}]: decoded content sha256 mismatch: expected ${pin.sha256}, got ${srcDigest}`
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Module-level validation — runs once at import time
// ---------------------------------------------------------------------------

const __dirname = dirname(fileURLToPath(import.meta.url));

// Allow override via environment variable for causal tamper testing
const snapshotPath =
  process.env.CONSUMER_V2_SNAPSHOT_PATH ||
  resolve(__dirname, 'producer-snapshots.json');

validateSnapshot(snapshotPath);

// ---------------------------------------------------------------------------
// Supported versions
// ---------------------------------------------------------------------------

const SUPPORTED_VERSIONS = ['portable-retry-policy/v1', 'portable-retry-policy/v2'];
const REQUIRED_FIELDS = ['schemaVersion', 'maxAttempts', 'baseDelayMs', 'maxDelayMs'];

// ---------------------------------------------------------------------------
// createSchedule — exported API
// ---------------------------------------------------------------------------

/**
 * Validates a retry policy and returns the array of retry delays.
 *
 * @param {object} policy - The policy object to validate.
 * @param {object} [options={}]
 * @param {string} [options.expectedVersion] - If supplied, must be one of the
 *   two supported version literals; policy.schemaVersion must equal it exactly.
 * @returns {number[]} Array of retry delay values in milliseconds.
 * @throws {PolicyValidationError} If validation fails.
 */
export function createSchedule(policy, { expectedVersion } = {}) {
  if (typeof policy !== 'object' || policy === null || Array.isArray(policy)) {
    throw new PolicyValidationError('INVALID_POLICY', 'policy must be a non-null object');
  }

  let version;

  if (expectedVersion !== undefined) {
    // expectedVersion must be one of the two supported literals
    if (!SUPPORTED_VERSIONS.includes(expectedVersion)) {
      throw new PolicyValidationError(
        'UNSUPPORTED_EXPECTED_VERSION',
        `expectedVersion must be one of ${SUPPORTED_VERSIONS.join(', ')}, got ${expectedVersion}`
      );
    }
    // policy.schemaVersion must equal expectedVersion exactly
    if (policy.schemaVersion !== expectedVersion) {
      throw new PolicyValidationError(
        'VERSION_MISMATCH',
        `policy.schemaVersion '${policy.schemaVersion}' does not match expectedVersion '${expectedVersion}'`
      );
    }
    version = expectedVersion;
  } else {
    // Route by declared schemaVersion
    if (!SUPPORTED_VERSIONS.includes(policy.schemaVersion)) {
      throw new PolicyValidationError(
        'UNSUPPORTED_VERSION',
        `policy.schemaVersion '${policy.schemaVersion}' is not a supported version`
      );
    }
    version = policy.schemaVersion;
  }

  // Check for missing required fields
  for (const field of REQUIRED_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(policy, field)) {
      throw new PolicyValidationError('MISSING_FIELD:' + field, `required field '${field}' is missing`);
    }
  }

  // Check for extra (unknown) fields
  const ownKeys = Object.keys(policy);
  for (const key of ownKeys) {
    if (!REQUIRED_FIELDS.includes(key)) {
      throw new PolicyValidationError('UNKNOWN_FIELD:' + key, `unknown field '${key}'`);
    }
  }

  const { maxAttempts, baseDelayMs, maxDelayMs } = policy;

  // Integer checks (no coercion, no fractions)
  for (const [name, val] of [
    ['maxAttempts', maxAttempts],
    ['baseDelayMs', baseDelayMs],
    ['maxDelayMs', maxDelayMs],
  ]) {
    if (typeof val !== 'number' || !Number.isInteger(val)) {
      throw new PolicyValidationError('NON_INTEGER:' + name, `'${name}' must be an integer, got ${val}`);
    }
  }

  // Range checks
  const maxAttemptsUpper = version === 'portable-retry-policy/v1' ? 5 : 8;

  if (maxAttempts < 1 || maxAttempts > maxAttemptsUpper) {
    throw new PolicyValidationError(
      'OUT_OF_RANGE:maxAttempts',
      `maxAttempts must be 1..${maxAttemptsUpper} for ${version}, got ${maxAttempts}`
    );
  }

  if (baseDelayMs < 0 || baseDelayMs > 60000) {
    throw new PolicyValidationError(
      'OUT_OF_RANGE:baseDelayMs',
      `baseDelayMs must be 0..60000, got ${baseDelayMs}`
    );
  }

  if (maxDelayMs < 0 || maxDelayMs > 60000) {
    throw new PolicyValidationError(
      'OUT_OF_RANGE:maxDelayMs',
      `maxDelayMs must be 0..60000, got ${maxDelayMs}`
    );
  }

  if (maxDelayMs < baseDelayMs) {
    throw new PolicyValidationError(
      'CAP_BELOW_BASE',
      `maxDelayMs (${maxDelayMs}) must be >= baseDelayMs (${baseDelayMs})`
    );
  }

  // Compute retry schedule: for i = 1 .. maxAttempts-1, delay = min(maxDelayMs, baseDelayMs * 2^(i-1))
  const delays = [];
  for (let i = 1; i <= maxAttempts - 1; i++) {
    delays.push(Math.min(maxDelayMs, baseDelayMs * Math.pow(2, i - 1)));
  }

  return delays;
}
