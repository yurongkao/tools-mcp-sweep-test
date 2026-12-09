# Return-A operator verification repair candidate

This is a local operator candidate, pending qualification on the user Mac. It is not a native-worker pass, published commit or accepted task. The native budget-exceeded result, original verifier and partial-work receipts remain preserved.

Keep the accepted B `consumer-v2.mjs` and `producer-snapshots.json` bytes unchanged. This candidate changes only `verify-roundtrip-v2.mjs` and this README. It verifies their external byte counts, SHA-256 hashes and Git blob identities before importing B or parsing the snapshot.

The 40 selected checks are the existing 31 policy checks, the exact three B routing cases (v1 rejects six attempts; v2 accepts six and eight), and the six actual snapshot-tamper cases (wrong commit, declared digest, source bytes, encoding, malformed JSON and same-version source substitution). Each tamper imports the actual B module in a fresh Node process with its altered snapshot. Rejection proves the immutable outer byte/digest boundary, not execution of deeper nested guards.

Two further use-order probes run disposable copies of the actual verifier in fresh Node processes. A mutated module contains an execution marker; an invalid same-length snapshot has a narrowly targeted JSON.parse marker. Both must exit at Phase 0 before import/parse, with no marker written. These replace the original hash-comparison-only probes.

Run only in a new owned private directory on the Mac with Node v26.8.2 and an owned private TMPDIR. Use the separately reviewed qualification helper to verify all input pins, run this candidate, and preserve original files. There is no network, model call, dependency install, worker, PR, merge, deployment or terminal replacement. Child processes receive no credentials or inherited Node preload configuration. Cleanup removes only each newly created private temporary directory.

A local pass remains operator-candidate evidence until explicitly approved publication and independent provider readback. No change to the original request's $3/two-repair budget is made or implied.

## Immutable source provenance

Consumer B is `yurongkao/dandela-dmops-stage7-consumer` commit `88038d6fdb72707ddbe27b8a58dc1991eea61db7` (PR #4), task `DMOPS-PROSPECTIVE-B-V2-20261209`. Its source directory is `project/fixtures/stage7/consumer-v2/`. The two files are copied verbatim here:

| File | Bytes | SHA-256 | Git blob SHA-1 |
| --- | ---: | --- | --- |
| consumer-v2.mjs | 12958 | 9334f99ea3dcdf6054b5fc7ec433327f9524b97eaa0bba0fdcc9971804f4d395 | 4aa1647d8fd8f45b9ba78ff8a970a4b82ec6c74c |
| producer-snapshots.json | 14595 | ecd413441e533babd1cdf6e5c823c90b008cf7358a0ec60bdc1a1e05cdbdcdea | 594d00f0af2b4b29fdf957141e16519a6e25c9bf |

The snapshot contains producer A `yurongkao/tools-mcp-sweep-test` v1 at `e73a2401b7afaad5d09e1e15d69068f3298c1ec9` and final v2 at `0750fa1f284555389746ac9fa2733e85afe13774` (PR #8). No floating branch is an input. Previous B Mac qualification is retained historical evidence; it is not execution of this return-A candidate.

The original default-v1 routing success, unknown-version denial and six original policy-validation cases are retained as eight additional regression checks. They must all pass, are reported separately as `additional_regressions`, and do not inflate or replace the selected 40 checks or the two use-order probes.
