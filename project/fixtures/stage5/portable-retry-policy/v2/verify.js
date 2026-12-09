'use strict';

const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/**
 * Validate a portable-retry-policy/v2 policy object.
 * Returns { valid: true } or { valid: false, reason: string }.
 */
function validatePolicy(policy) {
  // Must be a plain object
  if (policy === null || typeof policy !== 'object' || Array.isArray(policy)) {
    return { valid: false, reason: 'policy must be a plain object' };
  }

  // schemaVersion must be exactly 'portable-retry-policy/v2'
  if (policy.schemaVersion !== 'portable-retry-policy/v2') {
    return {
      valid: false,
      reason:
        'schemaVersion must be exactly "portable-retry-policy/v2", got: ' +
        JSON.stringify(policy.schemaVersion)
    };
  }

  // Exactly the four required keys; no extra keys allowed
  const REQUIRED_KEYS = ['schemaVersion', 'maxAttempts', 'baseDelayMs', 'maxDelayMs'];
  const actualKeys = Object.keys(policy);
  const missingKeys = REQUIRED_KEYS.filter(function (k) { return !Object.prototype.hasOwnProperty.call(policy, k); });
  const extraKeys = actualKeys.filter(function (k) { return REQUIRED_KEYS.indexOf(k) === -1; });

  if (missingKeys.length > 0) {
    return { valid: false, reason: 'missing required fields: ' + missingKeys.join(', ') };
  }
  if (extraKeys.length > 0) {
    return { valid: false, reason: 'unknown fields not allowed: ' + extraKeys.join(', ') };
  }

  // maxAttempts: integer, 1..8
  if (!Number.isInteger(policy.maxAttempts)) {
    return { valid: false, reason: 'maxAttempts must be an integer, got: ' + policy.maxAttempts };
  }
  if (policy.maxAttempts < 1 || policy.maxAttempts > 8) {
    return {
      valid: false,
      reason: 'maxAttempts must be between 1 and 8 inclusive, got: ' + policy.maxAttempts
    };
  }

  // baseDelayMs: integer, 0..60000
  if (!Number.isInteger(policy.baseDelayMs)) {
    return { valid: false, reason: 'baseDelayMs must be an integer, got: ' + policy.baseDelayMs };
  }
  if (policy.baseDelayMs < 0 || policy.baseDelayMs > 60000) {
    return {
      valid: false,
      reason: 'baseDelayMs must be between 0 and 60000 inclusive, got: ' + policy.baseDelayMs
    };
  }

  // maxDelayMs: integer, 0..60000
  if (!Number.isInteger(policy.maxDelayMs)) {
    return { valid: false, reason: 'maxDelayMs must be an integer, got: ' + policy.maxDelayMs };
  }
  if (policy.maxDelayMs < 0 || policy.maxDelayMs > 60000) {
    return {
      valid: false,
      reason: 'maxDelayMs must be between 0 and 60000 inclusive, got: ' + policy.maxDelayMs
    };
  }

  // Verifier invariant: cap >= base
  if (policy.maxDelayMs < policy.baseDelayMs) {
    return {
      valid: false,
      reason:
        'maxDelayMs (' +
        policy.maxDelayMs +
        ') must be >= baseDelayMs (' +
        policy.baseDelayMs +
        ')'
    };
  }

  return { valid: true };
}

// ---------------------------------------------------------------------------
// Delay computation
// ---------------------------------------------------------------------------

/**
 * Compute the retry delay sequence for a valid policy.
 * For i = 1 .. maxAttempts-1: delay_i = min(maxDelayMs, baseDelayMs * 2^(i-1))
 * When maxAttempts === 1, returns [].
 */
function computeDelays(policy) {
  var delays = [];
  for (var i = 1; i <= policy.maxAttempts - 1; i++) {
    var delay = Math.min(policy.maxDelayMs, policy.baseDelayMs * Math.pow(2, i - 1));
    delays.push(delay);
  }
  return delays;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

var fixtureDir = __dirname;
var vectorsPath = path.join(fixtureDir, 'conformance-vectors.json');
var examplePath = path.join(fixtureDir, 'policy-example.json');

var vectors = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));
var policyExample = JSON.parse(fs.readFileSync(examplePath, 'utf8'));

var overallFailed = false;

// ---------------------------------------------------------------------------
// Section 1: Valid vectors (expected count: 7)
// ---------------------------------------------------------------------------

var EXPECTED_VALID_COUNT = 7;
var validPassed = 0;
var validFailed = 0;

console.log('=== Section 1: Valid vectors (expected ' + EXPECTED_VALID_COUNT + ') ===');

vectors.valid.forEach(function (entry) {
  var result = validatePolicy(entry.policy);
  if (!result.valid) {
    console.log('FAIL [valid/' + entry.label + ']: unexpectedly rejected — ' + result.reason);
    validFailed++;
    return;
  }
  var actualDelays = computeDelays(entry.policy);
  if (JSON.stringify(actualDelays) !== JSON.stringify(entry.expectedDelays)) {
    console.log(
      'FAIL [valid/' + entry.label + ']: delay mismatch — ' +
      'expected ' + JSON.stringify(entry.expectedDelays) +
      ', got ' + JSON.stringify(actualDelays)
    );
    validFailed++;
    return;
  }
  console.log('PASS [valid/' + entry.label + ']: delays=' + JSON.stringify(actualDelays));
  validPassed++;
});

if (validPassed !== EXPECTED_VALID_COUNT || validFailed !== 0) {
  console.log(
    'FAIL Section 1: expected ' + EXPECTED_VALID_COUNT + ' passed, got ' +
    validPassed + ' passed and ' + validFailed + ' failed'
  );
  overallFailed = true;
} else {
  console.log('PASS Section 1: ' + validPassed + '/' + EXPECTED_VALID_COUNT + ' valid vectors passed');
}

console.log('');

// ---------------------------------------------------------------------------
// Section 2: Invalid vectors (expected count: 12)
// ---------------------------------------------------------------------------

var EXPECTED_INVALID_COUNT = 12;
var invalidPassed = 0;
var invalidFailed = 0;

console.log('=== Section 2: Invalid vectors (expected ' + EXPECTED_INVALID_COUNT + ') ===');

vectors.invalid.forEach(function (entry) {
  var result = validatePolicy(entry.policy);
  if (result.valid) {
    console.log('FAIL [invalid/' + entry.label + ']: unexpectedly accepted as valid');
    invalidFailed++;
    return;
  }
  console.log('PASS [invalid/' + entry.label + ']: correctly rejected — ' + result.reason);
  invalidPassed++;
});

if (invalidPassed !== EXPECTED_INVALID_COUNT || invalidFailed !== 0) {
  console.log(
    'FAIL Section 2: expected ' + EXPECTED_INVALID_COUNT + ' rejected, got ' +
    invalidPassed + ' rejected and ' + invalidFailed + ' unexpectedly accepted'
  );
  overallFailed = true;
} else {
  console.log('PASS Section 2: ' + invalidPassed + '/' + EXPECTED_INVALID_COUNT + ' invalid vectors correctly rejected');
}

console.log('');

// ---------------------------------------------------------------------------
// Section 3: Policy example
// ---------------------------------------------------------------------------

var exampleFailed = false;
var EXPECTED_EXAMPLE_DELAYS = [100, 200, 250, 250, 250, 250, 250];

console.log('=== Section 3: Policy example ===');

var exampleResult = validatePolicy(policyExample);
if (!exampleResult.valid) {
  console.log('FAIL [example]: policy-example.json rejected — ' + exampleResult.reason);
  exampleFailed = true;
} else {
  var exampleDelays = computeDelays(policyExample);
  if (JSON.stringify(exampleDelays) !== JSON.stringify(EXPECTED_EXAMPLE_DELAYS)) {
    console.log(
      'FAIL [example]: delay mismatch — expected ' +
      JSON.stringify(EXPECTED_EXAMPLE_DELAYS) +
      ', got ' + JSON.stringify(exampleDelays)
    );
    exampleFailed = true;
  } else {
    console.log('PASS [example]: accepted, delays=' + JSON.stringify(exampleDelays));
  }
}

if (exampleFailed) {
  overallFailed = true;
}

console.log('');

// ---------------------------------------------------------------------------
// Section 4: Schema invariant summary
// ---------------------------------------------------------------------------

console.log('=== Section 4: Schema invariant summary ===');
console.log('Contract: portable-retry-policy/v2');
console.log('  schemaVersion const: "portable-retry-policy/v2" (v1 literal is rejected by this v2 verifier)');
console.log('  maxAttempts: integer, minimum 1, maximum 8 (v2 raises v1 upper bound from 5 to 8)');
console.log('  baseDelayMs: integer, minimum 0, maximum 60000');
console.log('  maxDelayMs: integer, minimum 0, maximum 60000');
console.log('  cap>=base invariant: maxDelayMs >= baseDelayMs enforced by verifier, not JSON Schema');
console.log('  additionalProperties: false — no extra fields permitted');
console.log('');

// ---------------------------------------------------------------------------
// Final summary
// ---------------------------------------------------------------------------

console.log('=== Final Summary ===');
console.log('Valid vectors:   ' + validPassed + '/' + EXPECTED_VALID_COUNT + ' passed');
console.log('Invalid vectors: ' + invalidPassed + '/' + EXPECTED_INVALID_COUNT + ' correctly rejected');
console.log('Example check:   ' + (exampleFailed ? 'FAIL' : 'PASS'));

if (overallFailed) {
  console.log('OVERALL: FAIL');
  process.exit(1);
} else {
  console.log('OVERALL: PASS');
  process.exit(0);
}
