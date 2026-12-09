# portable-retry-policy/v2

V2 of the portable retry-policy contract. The only semantic change from v1 is that `maxAttempts` upper bound is raised from 5 to **8**. The `schemaVersion` field holds the constant string `"portable-retry-policy/v2"`.

## Fields

Exactly four required fields; no additional fields are permitted:

| Field | Type | Range | Description |
|---|---|---|---|
| `schemaVersion` | string | must be `"portable-retry-policy/v2"` | Version discriminator |
| `maxAttempts` | integer | 1–8 | Total attempt count including the initial attempt |
| `baseDelayMs` | integer | 0–60000 | Base delay in milliseconds for the first retry |
| `maxDelayMs` | integer | 0–60000 | Delay cap in milliseconds; must be ≥ `baseDelayMs` |

## Retry delay formula

For retry index i = 1 through `maxAttempts - 1`:

```
delay_i = min(maxDelayMs, baseDelayMs × 2^(i−1))
```

When `maxAttempts = 1`, no retries occur and the delay array is empty (`[]`).

### Example delays

| maxAttempts | baseDelayMs | maxDelayMs | Delay array |
|---|---|---|---|
| 3 | 100 | 800 | `[100, 200]` |
| 1 | 100 | 800 | `[]` |
| 5 | 100 | 250 | `[100, 200, 250, 250]` |
| 6 | 100 | 250 | `[100, 200, 250, 250, 250]` |
| 8 | 100 | 250 | `[100, 200, 250, 250, 250, 250, 250]` |
| 8 | 60000 | 60000 | `[60000, 60000, 60000, 60000, 60000, 60000, 60000]` |

## Validation invariants

- All four fields are required; unknown or extra fields are rejected.
- `maxDelayMs >= baseDelayMs` is enforced by the **verifier**, not by the JSON Schema (`additionalProperties: false` handles extra-field rejection; the cap/base relationship is a verifier-side invariant).
- Fractional numeric values are rejected (`Number.isInteger` check).
- `schemaVersion` must be exactly `"portable-retry-policy/v2"`; the v1 literal `"portable-retry-policy/v1"` is rejected by this v2 verifier.
- `maxAttempts = 9` is out of range and rejected (v2 maximum is 8).

## Files in this directory

| File | Purpose |
|---|---|
| `schema.json` | JSON Schema draft-07 definition |
| `policy-example.json` | Example valid policy (maxAttempts=8, baseDelayMs=100, maxDelayMs=250) |
| `conformance-vectors.json` | 7 valid and 12 invalid test vectors |
| `verify.js` | Standalone Node.js verifier (Node built-ins only, no dependencies) |

## Running the verifier

From the **repository root**:

```
node project/fixtures/stage5/portable-retry-policy/v2/verify.js
```

Expected output on success:

```
=== Section 1: Valid vectors (expected 7) ===
...
PASS Section 1: 7/7 valid vectors passed

=== Section 2: Invalid vectors (expected 12) ===
...
PASS Section 2: 12/12 invalid vectors correctly rejected

=== Section 3: Policy example ===
PASS [example]: accepted, delays=[100,200,250,250,250,250,250]

=== Section 4: Schema invariant summary ===
...

=== Final Summary ===
Valid vectors:   7/7 passed
Invalid vectors: 12/12 correctly rejected
Example check:   PASS
OVERALL: PASS
```

Exit code 0 means all checks passed. Any unexpected acceptance or rejection produces a non-zero exit code.

## Relationship to existing CI and v1

The existing GitHub Actions CI job for this repository checks `project/fixtures/stage5/retry-policy.json` (the original Stage 5 fixture). **That CI job is NOT the semantic oracle for v2.** It neither runs nor validates this v2 verifier. The v2 verifier must be run explicitly with the command above.

The v1 contract (original PR artifacts at commit `e73a2401b7afaad5d09e1e15d69068f3298c1ec9`) is not on main and has not been modified. This v2 fixture is independent and does not modify any v1 files or the original Stage 5 `retry-policy.json`.

## Wave context

This fixture is the **wave 1 producer** (A) in a prospective A→B→A compatibility test wave. It publishes the v2 contract for a future B consumer to prove simultaneous version routing. The B consumer and return-to-producer steps are subsequent tasks not implemented here.
