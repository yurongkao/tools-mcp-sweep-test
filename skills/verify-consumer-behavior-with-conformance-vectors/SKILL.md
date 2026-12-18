---
id: "1e5f40e1-4e18-586f-b474-d5c2ba333019"
version: "1.0.0"
source_type: "human_curated"
lifecycle_state: "human_approved"
origin_event:
  event_id: "project-skill:1e5f40e14e18186ff474"
  event_type: "skill_proposal_generated"
  actor: "steward:860db0ac-4dfd-4101-a602-ea3f575be95a"
  occurred_at: "2026-12-17T21:07:17.828Z"
review_event:
  event_id: "1e5f40e1-4e18-586f-b474-d5c2ba333019"
  event_type: "skill_proposal_accepted"
  actor: "human_reviewer"
  occurred_at: "2026-12-18T02:07:44.562+00:00"
  reviewer_actor: "steward:860db0ac-4dfd-4101-a602-ea3f575be95a"
  review_artifact: "project://8c2baaf5-d0ee-48fe-84e7-e6a75fb14b6a/skill-proposals/1e5f40e1-4e18-586f-b474-d5c2ba333019"
created_by_actor: "steward:860db0ac-4dfd-4101-a602-ea3f575be95a"
scope:
  project_id: "8c2baaf5-d0ee-48fe-84e7-e6a75fb14b6a"
  visibility: "project"
  runtime_scope: "activation_required"
invocation_contract:
  command: "use_skill"
  input_schema:
    type: "object"
  output_schema:
    type: "object"
  required_tools: []
disclosure_summary: "Run frozen positive and negative conformance vectors through the delivered public consumer API. Verify actual outputs and rejection outcomes. Report case counts and exit status."
---
# Verify consumer behavior with conformance vectors

Run frozen positive and negative conformance vectors through the delivered public consumer API. Verify actual outputs and rejection outcomes. Report case counts and exit status.

## When to use

Use for an authorized consumer compatibility or contract verification task with pinned consumer code and versioned producer vectors. Check supported limits and version mismatch rejection when the task specifies multiple versions.

## Acceptance checks

- Invoke the delivered public API for every authorized positive and negative vector and report the actual outcomes.
- Change one expected output in a disposable copy and verify that the verifier identifies the failing case and exits nonzero.
- When versions are pinned verify supported limits and default routing and expected version mismatch rejection.
