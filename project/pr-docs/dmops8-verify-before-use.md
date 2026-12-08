# DMOPS8: Verify-Before-Use Consumption and Boundary Repair

## Task Identifier
DMOPS8 — `deaf94a4-fbd4-43ef-8891-fb3f233ecc4a`

## Skill Consumed
- **Skill:** Verify immutable input before import or parsing
- **Skill ID:** `728cba8d-0c16-5d3f-aa02-5436e4b0ccb9`
- **Version ID:** `b7579da0-14ce-43ba-8cda-428815f46e03`
- **Activation ID:** `ab068750-df20-4b15-8d12-8352e1b35960`
- Skill loaded via `use_skill` before implementation; activation confirmed.

## Scope Files Created

Four files created under `project/fixtures/stage5/portable-policy/interop/`:

| File | Action | Notes |
|---|---|---|
| `consumer.mjs` | Created verbatim | Byte-for-byte from beforeimage; SHA-256 `14ef3b2ea47396e6c7262e8e6553f19d70c741e336b5127d09dc9626f7c2c900`; 10283 bytes |
| `producer-snapshot.json` | Created verbatim | Byte-for-byte from beforeimage; SHA-256 `9782ed802549e9fdcd311d79e6f948e02331bb74627097ce1bbfdb22679c1408`; 5773 bytes |
| `verify-roundtrip.mjs` | Narrowly repaired | Early-stop pre-checks added before import and before JSON.parse |
| `README.md` | Updated | Documents early-stop boundary behavior accurately |

## Repair Applied to `verify-roundtrip.mjs`

The original verifier checked consumer.mjs and producer-snapshot.json identity
using `check()` calls that only record failures and continue — the module could
still be imported and the JSON could still be parsed after a mismatch.

The repair (per the verify-before-use skill procedure) adds two early-terminating
pre-check boundaries:

1. **Before `import('./consumer.mjs')`**: After reading `consumerBuf`, the verifier
   checks byte count, SHA-256, and Git blob SHA-1 against the hardcoded constants.
   On any mismatch, it writes a `PRECHECK FAIL` message to stderr and calls
   `process.exit(1)` immediately. The module is never imported.

2. **Before `JSON.parse(snapshotBuf)`**: After reading `snapshotBuf`, the same
   three checks (byte count, SHA-256, Git blob SHA-1) are performed against the
   hardcoded constants. On any mismatch, it writes a `PRECHECK FAIL` message to
   stderr and calls `process.exit(1)` immediately. The JSON is never parsed.

These replace the original `check()` calls for file integrity. All 22 existing
test cases (identity=1, valid=4, invalid=8, additional=3, tamper=6) are preserved
unchanged and are only reached when all six pre-checks pass.

## Expected Verification Outcome

```
Checks: identity=1 valid=4 invalid=8 additional=3 tamper=6 total=22
Failed: 0
Result: PASS
```

Exit code: `0`

**NOT_RUN** — No `run_check` authorization was provided. Independent Mac
qualification will verify by running:

```bash
node project/fixtures/stage5/portable-policy/interop/verify-roundtrip.mjs
```

Causal probes for the early-stop boundary: substitute a modified consumer.mjs or
producer-snapshot.json and observe immediate `PRECHECK FAIL` stderr output with
exit code `1`, before any test case output.

## CI Note

The existing Ubuntu CI on this PR checks the Stage 5 `retry-policy.json`
invariant (`maxAttempts=3`). That workflow is fixture validation, not proof of
the interoperability semantics. One CI run is authorized; no retry, merge, or
deployment.

## Preservation

- `project/fixtures/stage5/retry-policy.json` — `maxAttempts=3`, untouched.
- `SKILL.md`, `materialization.json`, dependencies, workflows, configuration — untouched.
- Prior PRs (#1, #2, #3, #4) — preserved.
- Consumer B's PR #2 (`yurongkao/dandela-dmops-stage7-consumer/pull/2`) — not merged or altered.
