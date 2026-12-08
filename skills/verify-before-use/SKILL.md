---
{
  "id": "728cba8d-0c16-5d3f-aa02-5436e4b0ccb9",
  "version": "1.0.0",
  "source_type": "human_curated",
  "lifecycle_state": "human_approved",
  "origin_event": {
    "event_id": "project-skill:9d0cec3e39f986942bfd",
    "event_type": "skill_proposal_generated",
    "actor": "steward:860db0ac-4dfd-4101-a602-ea3f575be95a",
    "occurred_at": "2026-12-08T18:58:16.846Z"
  },
  "review_event": {
    "event_id": "9d0cec3e-39f9-5694-abfd-d25f0a29fa37",
    "event_type": "skill_proposal_accepted",
    "actor": "human_reviewer",
    "occurred_at": "2026-12-08T19:12:10.501Z",
    "reviewer_actor": "steward:860db0ac-4dfd-4101-a602-ea3f575be95a",
    "review_artifact": "project://8c2baaf5-d0ee-48fe-84e7-e6a75fb14b6a/skill-proposals/9d0cec3e-39f9-5694-abfd-d25f0a29fa37"
  },
  "created_by_actor": "steward:860db0ac-4dfd-4101-a602-ea3f575be95a",
  "scope": {
    "project_id": "8c2baaf5-d0ee-48fe-84e7-e6a75fb14b6a",
    "visibility": "project",
    "runtime_scope": "activation_required"
  },
  "invocation_contract": {
    "command": "use_skill",
    "input_schema": {
      "type": "object"
    },
    "output_schema": {
      "type": "object"
    },
    "required_tools": []
  },
  "disclosure_summary": "Verify pinned external bytes and stop before importing or parsing any mismatched input."
}
---
# Verify before use

When a project task consumes an independently pinned external module or structured fixture:

1. Read the original bytes without importing, evaluating, or parsing them. Compare their complete SHA-256 with the independently approved pin. Never replace an expected pin to fit the input.
2. If any prerequisite identity check fails, stop before module import, JSON parsing, evaluation, or use. Accumulating an error while continuing is not a fail-closed boundary.
3. Only after all prerequisite pins succeed, import or parse the bytes. Preserve existing successful-input semantics and validation. This procedure grants no additional tools, paths, network access, or execution permissions.
4. Where the admitted task allows local checks, use disposable copies for causal checks: a mismatched module with a harmless top-level throw must stop at the hash check before import; invalid JSON must stop at the hash check before parsing. Never mutate the approved originals for these checks. If checks are unavailable under the contract, report them as not performed.
5. Report exact artifact identities, observed checks, and limitations. Do not report an unexecuted check as passed or infer model-quality/cost improvement from loading this skill.

## Provenance and limits

This procedure implements the accepted proposal's three expectations: reject mismatched modules before import, reject mismatched JSON before parsing, and preserve valid pinned-input checks. The return-A two-guard artifact repair 9d7d5031b32fcaf108c794c2ccced94a9f7d9a64 and its separate Mac causal evidence motivated the procedure. They are not a prior native invocation of this skill.

The native proposal critic passed one disjoint held-out summary; advisory confidence was 0.64 below 0.70. Those bounded summaries establish neither executed import/parse rejection nor native runtime benefit. Actual version activation, invocation and worker outcomes require separate native owner actions. Repository materialization alone does not authorize runtime use.
