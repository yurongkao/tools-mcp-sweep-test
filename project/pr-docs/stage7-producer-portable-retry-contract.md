# Stage 7 – Producer Portable Retry Contract

## What was added

Four files under `project/contracts/portable-retry-policy/v1/`:

| File | Purpose |
|---|---|
| `schema.json` | Strict JSON Schema (draft-07) for the `portable-retry-policy/v1` object. All four fields required; `additionalProperties: false`. |
| `policy-example.json` | Canonical example policy: `maxAttempts=3`, `baseDelayMs=100`, `maxDelayMs=800`. |
| `conformance-vectors.json` | Required valid and invalid test vectors covering all specified scenarios. |
| `verify.js` | Node.js verifier (built-ins only) that validates the schema contract and checks vector consistency. |
| `README.md` | Human-readable documentation of fields, constraint, delay formula, and conformance vectors. |

## Why

Stage 7 of the DMOPS pipeline. Produces a portable retry-policy contract that a consumer in a separate repository can adopt without taking a dependency on this application's internals.

## What the verifier checks

1. `policy-example.json` passes schema validation and the `maxDelayMs >= baseDelayMs` constraint.
2. Every **valid** vector: policy is schema-valid, constraint holds, computed delays match `expectedDelays` using `min(maxDelayMs, baseDelayMs × 2^(i−1))`.
3. Every **invalid** vector: policy is correctly rejected by the schema or the cross-field constraint.

Rejection cases cover: fractional `maxAttempts`, out-of-range values (`0`, `6`, `-1`, `60001`), missing required field, unknown field, and cap below base.

## Preserved files

`project/fixtures/stage5/retry-policy.json` is untouched.

No existing fixtures, dependencies, workflows, or configuration files were modified.
