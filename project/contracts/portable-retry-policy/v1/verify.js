'use strict';

const fs = require('fs');
const path = require('path');

// ---------------------------------------------------------------------------
// Load contract files
// ---------------------------------------------------------------------------
const dir = __dirname;

function loadJson(filename) {
  const fullPath = path.join(dir, filename);
  try {
    return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch (err) {
    console.error(`FAIL: Could not load ${filename}: ${err.message}`);
    process.exit(1);
  }
}

const schema = loadJson('schema.json');
const policyExample = loadJson('policy-example.json');
const vectors = loadJson('conformance-vectors.json');

// ---------------------------------------------------------------------------
// Minimal JSON Schema draft-07 validator
// Supports: type (with strict integer check), const, minimum, maximum,
//           required, additionalProperties, properties
// ---------------------------------------------------------------------------
function validateSchema(schema, value, path) {
  const errors = [];

  // type check
  if (schema.type !== undefined) {
    if (schema.type === 'integer') {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        errors.push(`${path}: expected integer, got ${JSON.stringify(value)}`);
        // Cannot check further numeric constraints meaningfully
        return errors;
      }
    } else if (schema.type === 'string') {
      if (typeof value !== 'string') {
        errors.push(`${path}: expected string, got ${JSON.stringify(value)}`);
        return errors;
      }
    } else if (schema.type === 'object') {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        errors.push(`${path}: expected object, got ${JSON.stringify(value)}`);
        return errors;
      }
    } else if (schema.type === 'array') {
      if (!Array.isArray(value)) {
        errors.push(`${path}: expected array, got ${JSON.stringify(value)}`);
        return errors;
      }
    }
  }

  // const
  if (schema.const !== undefined) {
    if (value !== schema.const) {
      errors.push(`${path}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
    }
  }

  // minimum / maximum (only reached for valid integer or number)
  if (schema.minimum !== undefined && typeof value === 'number') {
    if (value < schema.minimum) {
      errors.push(`${path}: value ${value} is less than minimum ${schema.minimum}`);
    }
  }
  if (schema.maximum !== undefined && typeof value === 'number') {
    if (value > schema.maximum) {
      errors.push(`${path}: value ${value} is greater than maximum ${schema.maximum}`);
    }
  }

  // Object-specific checks
  if (schema.type === 'object' && typeof value === 'object' && value !== null && !Array.isArray(value)) {
    // required
    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) {
          errors.push(`${path}: missing required field "${key}"`);
        }
      }
    }

    // additionalProperties: false
    if (schema.additionalProperties === false && schema.properties) {
      for (const key of Object.keys(value)) {
        if (!Object.prototype.hasOwnProperty.call(schema.properties, key)) {
          errors.push(`${path}: unknown field "${key}"`);
        }
      }
    }

    // properties
    if (schema.properties) {
      for (const [key, propSchema] of Object.entries(schema.properties)) {
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          const childErrors = validateSchema(propSchema, value[key], `${path}.${key}`);
          errors.push(...childErrors);
        }
      }
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Validate that a policy passes schema AND the maxDelayMs >= baseDelayMs rule
// Returns an array of error strings (empty = valid).
// ---------------------------------------------------------------------------
function validatePolicy(policy) {
  const errors = validateSchema(schema, policy, 'policy');
  // Cross-field constraint (not expressible as a standard JSON Schema keyword)
  if (errors.length === 0) {
    if (typeof policy.maxDelayMs === 'number' && typeof policy.baseDelayMs === 'number') {
      if (policy.maxDelayMs < policy.baseDelayMs) {
        errors.push(
          `policy: maxDelayMs (${policy.maxDelayMs}) must be >= baseDelayMs (${policy.baseDelayMs})`
        );
      }
    }
  }
  return errors;
}

// ---------------------------------------------------------------------------
// Delay-vector computation
// For retry i from 1 through maxAttempts-1:
//   delay_i = min(maxDelayMs, baseDelayMs * 2^(i-1))
// ---------------------------------------------------------------------------
function computeDelays(policy) {
  const delays = [];
  for (let i = 1; i <= policy.maxAttempts - 1; i++) {
    const delay = Math.min(policy.maxDelayMs, policy.baseDelayMs * Math.pow(2, i - 1));
    delays.push(delay);
  }
  return delays;
}

// ---------------------------------------------------------------------------
// Deep equality for number arrays
// ---------------------------------------------------------------------------
function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Run verification
// ---------------------------------------------------------------------------
let failures = 0;

// 1. Validate policy-example.json
console.log('--- Validating policy-example.json ---');
const exampleErrors = validatePolicy(policyExample);
if (exampleErrors.length > 0) {
  console.error('FAIL: policy-example.json is invalid:');
  exampleErrors.forEach(e => console.error('  ' + e));
  failures++;
} else {
  console.log('PASS: policy-example.json is valid');
}

// 2. Valid conformance vectors
console.log('\n--- Valid conformance vectors ---');
for (const vec of vectors.valid) {
  const label = vec.label || '(unlabeled)';
  const errors = validatePolicy(vec.policy);
  if (errors.length > 0) {
    console.error(`FAIL [${label}]: policy should be valid but got errors:`);
    errors.forEach(e => console.error('  ' + e));
    failures++;
    continue;
  }
  const computed = computeDelays(vec.policy);
  if (!arraysEqual(computed, vec.expectedDelays)) {
    console.error(
      `FAIL [${label}]: delay mismatch — expected ${JSON.stringify(vec.expectedDelays)}, computed ${JSON.stringify(computed)}`
    );
    failures++;
  } else {
    console.log(`PASS [${label}]: delays = ${JSON.stringify(computed)}`);
  }
}

// 3. Invalid conformance vectors — each must be rejected
console.log('\n--- Invalid conformance vectors ---');
for (const vec of vectors.invalid) {
  const label = vec.label || '(unlabeled)';
  const errors = validatePolicy(vec.policy);
  if (errors.length === 0) {
    console.error(`FAIL [${label}]: expected rejection but policy passed validation`);
    failures++;
  } else {
    console.log(`PASS [${label}]: correctly rejected — ${errors[0]}`);
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log('\n--- Summary ---');
if (failures === 0) {
  console.log('All checks passed.');
  process.exit(0);
} else {
  console.error(`${failures} check(s) failed.`);
  process.exit(1);
}
