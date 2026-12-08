# Stage 7 Interoperability: Producer-A ← Consumer-B Return

## Purpose

This directory implements the **A→B→A** connected return path for the Stage 7
portable-retry-policy/v1 interoperability work:

- **Producer A** (`yurongkao/tools-mcp-sweep-test` commit
  `e73a2401b7afaad5d09e1e15d69068f3298c1ec9`) defined the immutable
  `portable-retry-policy/v1` contract (schema, conformance vectors, and verifier).

- **Consumer B** (`yurongkao/dandela-dmops-stage7-consumer` commit
  `f032c54dc5fe756862a4c3af89d9ca69c9ac0cd5`, PR #2) independently implemented
  `createschedule()` and `validateSnapshot()` against those pinned contracts, and
  passed 22 checks in independent Mac qualification
  (identity 1, valid 4, invalid 8, additional 3, tamper 6).

- **This directory** returns B's exact accepted implementation bytes into the
  producer-A repository for producer-side interoperability observation, without
  altering B's PR #2 or any existing producer contracts or Stage 5 fixtures.

Consumer B's PR #2 remains the accepted implementation input; it is not merged
or rewritten by this task.

---

## Immutable Identity Pins

### Level B — Transferred Files

| Artifact | Repository | Commit | File SHA-256 | Git Blob SHA-1 | Bytes |
|---|---|---|---|---|---|
| `consumer.mjs` | `yurongkao/dandela-dmops-stage7-consumer` | `f032c54dc5fe756862a4c3af89d9ca69c9ac0cd5` | `14ef3b2ea47396e6c7262e8e6553f19d70c741e336b5127d09dc9626f7c2c900` | `cf9ef5938e6a33ff2e42c6b54ec66d541d004343` | 10283 |
| `producer-snapshot.json` | `yurongkao/dandela-dmops-stage7-consumer` | `f032c54dc5fe756862a4c3af89d9ca69c9ac0cd5` | `9782ed802549e9fdcd311d79e6f948e02331bb74627097ce1bbfdb22679c1408` | `8700120b942c2f46fbe09b02d4a69f3a6abcd488` | 5773 |

### Level A — Embedded Producer Sources (decoded inside snapshot)

| Source Path | Bytes | SHA-256 | Git Blob SHA-1 |
|---|---|---|---|
| `project/contracts/portable-retry-policy/v1/schema.json` | 1009 | `e813021add5b1f23783d7c40ea0a5019330dbc2d096e3b3941f36a2a8ab787a2` | `cdef60244359ae5feddfeb3da7026097035fdca9` |
| `project/contracts/portable-retry-policy/v1/conformance-vectors.json` | 2716 | `58c307c087ca5eee38d2d8d81225405f6e8d0bcb4666c52cd5825d7e742affa7` | `ffd7447d978623562278bfbb95afd00b4bb62443` |

The Level-A pins describe the 1009-byte schema and 2716-byte conformance vectors
decoded from inside the snapshot. They are distinct from the 5773-byte snapshot
file hash and must never be conflated.

---

## Files in This Directory

| File | Description |
|---|---|
| `consumer.mjs` | Verbatim B implementation: `createschedule()` and `validateSnapshot()` |
| `producer-snapshot.json` | B's pinned producer-A snapshot with embedded base64 sources |
| `verify-roundtrip.mjs` | A-side verifier: file integrity → module import → 22 checks |
| `README.md` | This document |

---

## Checks Performed by `verify-roundtrip.mjs`

All 22 checks use Node built-ins only. No network, subprocesses, model calls,
external dependencies, or test frameworks.

### Identity (1 aggregate group)

- **Level-B file integrity** (6 subchecks):
  - `consumer.mjs`: byte length, SHA-256, Git blob SHA-1
  - `producer-snapshot.json`: byte length, SHA-256, Git blob SHA-1
- **Snapshot validation** via `validateSnapshot(original snapshot)`:
  verifies `repository === 'yurongkao/tools-mcp-sweep-test'`,
  `commit === 'e73a2401b7afaad5d09e1e15d69068f3298c1ec9'`, source count,
  paths, encoding, declared hashes, decoded byte lengths, computed SHA-256,
  and computed Git blob SHA-1 for each embedded source.
- **Level-A embedded source cross-checks** (6 subchecks):
  for each of the 2 embedded sources: byte length, SHA-256, Git blob SHA-1
  verified against hardcoded Level-A pins (not the 5773-byte snapshot hash).

### Valid Producer Vectors (4)

Exercise `createschedule()` on each conformance-vectors.json `valid` entry and
compare exact numeric retry arrays:

| Label | Expected delays |
|---|---|
| `3-attempts-base100-cap800` | `[100, 200]` |
| `1-attempt-no-retries` | `[]` |
| `5-attempts-base100-cap250` | `[100, 200, 250, 250]` |
| `zero-delay` | `[0, 0]` |

### Invalid Producer Vectors (8)

Each `invalid` conformance-vectors.json entry must cause `createschedule()` to
throw. Unexpected acceptance is a failure.

### Additional Policy Cases (3)

Extra cases exercising the module's exact semantics (counted separately from
producer vectors):

| Case | Input | Expected |
|---|---|---|
| Wrong `schemaVersion` | `schemaVersion: 'portable-retry-policy/v2'` | throw |
| Fractional `baseDelayMs` | `baseDelayMs: 0.5` | throw |
| Fractional `maxDelayMs` | `maxDelayMs: 100.5` | throw |

### Tamper Cases (6)

Each test deeply clones the original parsed snapshot (never edits retained files)
and calls `validateSnapshot()`. An exact `error.code` is required; returning
normally or throwing a different code is a failure.

| # | Tamper | Expected `error.code` |
|---|---|---|
| T1 | XOR first decoded schema byte with `0x01`, re-encode valid base64, keep all metadata | `BAD_SHA256` |
| T2 | `repository` substitution | `BAD_REPOSITORY` |
| T3 | `commit` substitution | `BAD_COMMIT` |
| T4 | `sources[0].sha256` substitution | `BAD_DECLARED_SHA256` |
| T5 | `sources[0].bytes` substitution | `BAD_DECLARED_BYTES` |
| T6 | `sources[0].gitBlobSha` substitution | `BAD_DECLARED_GIT_BLOB_SHA` |

---

## Running Locally

From repository root:

```bash
node project/fixtures/stage5/portable-policy/interop/verify-roundtrip.mjs
```

If the working directory is already `project/`:

```bash
node fixtures/stage5/portable-policy/interop/verify-roundtrip.mjs
```

Expected exit code: `0` (all 22 checks pass). Exit code `1` indicates one or
more failures with details printed to stderr.

---

## Execution Outcome

**NOT_RUN** — No `run_check` authorization was provided for this task.
Independent Mac qualification will verify exact delivered bytes separately by
running the verifier against the committed files.

The existing CI on this producer-A PR checks the Stage 5 `retry-policy.json`
invariant, not these interoperability semantics. A CI PASS on that workflow is
not a substitute for roundtrip verifier execution.

---

## Preservation Notes

- Consumer B's PR #2 (`yurongkao/dandela-dmops-stage7-consumer/pull/2`) remains
  the accepted implementation input and is not merged or altered by this task.
- Prior failed requests, original PR #1 failure, and repaired PR #2 acceptance
  are all preserved as evidence.
- Original producer contracts (`project/contracts/portable-retry-policy/v1/`),
  Stage 5 fixtures (`project/fixtures/stage5/retry-policy.json`), and all
  existing producer PRs are untouched.
- This task is useful A→B→A connected evidence, not automatic proof of all
  Stage 7 or broader DFRA requirements.


## Integrity-boundary review follow-up

Independent Mac verification of implementation e91948f5307767df701b31c955038a4ce3ab8f59 passed the 22 pinned roundtrip checks. Two additional disposable-copy probes reproduced that the original verifier continued importing or parsing after an integrity failure. Those original results remain retained.

This narrow operator repair adds explicit rejection gates before the consumer module import and before producer-vector JSON parsing. It preserves the exact B module, snapshot, scheduling semantics, conformance vectors, six causal tamper checks, and existing CI workflow. It introduces no automatic retry. Qualification of this candidate is separate from the original worker execution and CI result; no candidate pass is claimed by this source change.
