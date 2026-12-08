# portable-retry-policy/v1

A producer-defined contract describing a portable exponential-backoff retry policy.
Consumers in separate repositories can read this contract to implement compatible retry behaviour.

---

## Overview

A conforming policy document is a JSON object whose `schemaVersion` field is always
`"portable-retry-policy/v1"`. The schema is strict: exactly the four fields below are
required; any additional field causes validation to fail.

---

## Fields

| Field | Type | Range | Description |
|---|---|---|---|
| `schemaVersion` | string constant | `"portable-retry-policy/v1"` | Identifies the contract version. |
| `maxAttempts` | integer | 1 – 5 | Total attempts, **including** the initial attempt. A value of 1 means no retries. |
| `baseDelayMs` | integer | 0 – 60000 | Base delay in milliseconds applied to the first retry. |
| `maxDelayMs` | integer | 0 – 60000 | Maximum delay cap in milliseconds. |

---

## Constraint: maxDelayMs ≥ baseDelayMs

`maxDelayMs` **must** be greater than or equal to `baseDelayMs`.

This cross-field constraint cannot be expressed with a standard JSON Schema keyword and is
therefore enforced programmatically by the verifier script (`verify.js`). It is **not**
expressed as a custom or non-standard schema keyword.

---

## Delay Formula

For each retry `i` (1-indexed, ranging from 1 through `maxAttempts − 1`):

```
delay_i = min(maxDelayMs, baseDelayMs × 2^(i−1))
```

- `i = 1` is the first retry, occurring after the initial attempt.
- When `maxAttempts = 1` there are no retries and the delay array is empty.
- When `baseDelayMs = 0` every delay is 0 regardless of the exponent.

---

## Conformance Vectors

The following vectors are required by the specification.

| Label | maxAttempts | baseDelayMs | maxDelayMs | Expected delays |
|---|---:|---:|---:|---|
| 3-attempts-base100-cap800 | 3 | 100 | 800 | `[100, 200]` |
| 1-attempt-no-retries | 1 | 100 | 800 | `[]` |
| 5-attempts-base100-cap250 | 5 | 100 | 250 | `[100, 200, 250, 250]` |
| zero-delay | 3 | 0 | 0 | `[0, 0]` |

The full set of valid and invalid vectors (including rejection cases) is in
[`conformance-vectors.json`](./conformance-vectors.json).

---

## Validation

Run the verifier from the repository root:

```
node project/contracts/portable-retry-policy/v1/verify.js
```

The verifier:
1. Loads `schema.json`, `policy-example.json`, and `conformance-vectors.json`.
2. Validates `policy-example.json` against the schema.
3. Checks every valid vector: validates the policy and confirms the computed delay array matches `expectedDelays`.
4. Checks every invalid vector: confirms the policy is rejected (by schema or by the `maxDelayMs ≥ baseDelayMs` rule).
5. Exits with code `0` on full pass, `1` on any failure.

The verifier uses only Node.js built-in modules (`fs`, `path`).

---

## Example Policy

```json
{
  "schemaVersion": "portable-retry-policy/v1",
  "maxAttempts": 3,
  "baseDelayMs": 100,
  "maxDelayMs": 800
}
```

This produces retry delays of `[100, 200]` ms before the second and third attempts.
