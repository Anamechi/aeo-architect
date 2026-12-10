# Gemini image migration recovery and deployment handoff

Status: reconciled, offline-validated, NOT deployed. December 10, 2026.

## Recovery and baseline

- Repository: https://github.com/Anamechi/aeo-architect
- Branch: `migration/gemini-images-reconciled-2026-12-10`
- Original local branch preserved: `gemini-images-ready`, commit `91577526e0c6bbe5e4a5b03d079b5dc4621ae777`.
- Recovered migration cherry-picked with provenance, reconciled commit `5da6e7257449970b19f8831b920104d6d057b37b`.
- Base: latest fetched GitHub main `d2ea5cc` (favicon change included). Original local main/worktree and untracked files were not changed.
- Production read through Supabase MCP, project `hjbylbjbxjotbijzrwma`: generate-blog-image v34; bulk-regenerate-images v26; generate-cluster v20; generate-social-images v1. All four source bodies matched base main when trailing whitespace was ignored. All have verify_jwt=true.

## What was reconciled

Reused the original four-function direct Gemini migration. Kept December 2 editorial photo style, storage hosting, response contracts, master-prompt loading, author attribution and v20 cluster behavior. Preserved the six distinct questions with pillar/supporting roles, existing-title rejection, three planning attempts and cluster error status when planning fails. Migrated BOTH cluster text calls (planner and article writer) to the Google OpenAI-compatible endpoint and image calls to Google's generateContent endpoint. No migrations, frontend changes, auth changes or publish-gate changes.

The recovered commit message describes the historical billing blocker. The owner reported Gemini billing enabled and funded on December 10; successful paid image generation has NOT yet been independently tested. Model selection remains the existing recovered list: gemini-3.1-flash-image, gemini-3.1-flash-image-preview, gemini-2.5-flash-image; cluster text uses gemini-3.6-flash from the recovered implementation. Verify actual model availability for the funded key before deployment. Do not interpret this handoff as a model-access guarantee.

## Validation completed

`node scripts/check-gemini-migration.cjs` with TypeScript installed through the existing project dependencies. In the isolated local recovery checkout, dependencies were reused read-only via NODE_PATH=/Users/anamechi-admin/aeo-architect/node_modules.

46 offline assertions passed: four-function syntax, type-check with remote imports/Deno boundary stubbed, direct transport, camel/snake image responses, fallback on unavailable/quota models, nonretry auth failure, CORS preflight without outbound calls, v20 duplicate/existing-title rejection and direct planner tool schema. No network or database calls occurred in these tests. These are not a full Deno runtime check or funded integration test.

## Cold-start steps for ChatGPT / Ezra

1. Fetch GitHub and check out the exact branch. Read its current commit and this handoff; do not recreate the migration. Compare production function versions again before any deployment. If changed since the above baseline, reconcile first.
2. Obtain the already configured GEMINI_API_KEY through an approved secure runtime, never through chat or committed files. Confirm it belongs to the funded Google project. Run a single isolated image request and one planner/text request using the branch models and payloads. Do not invoke the production cluster, bulk or social generation functions as a smoke test: they write posts, images or overwrite files. No secrets, base64 image data or unrestricted error bodies in logs/handoffs.
3. On success, inspect one privately staged output for the approved editorial style and validate returned MIME type. Record the actual model and status without exposing the key. A funding report alone does not prove image-model quota.
4. Deployment is a SEPARATE next action under the owner's deployment direction. This recovery task explicitly forbids production changes. Preserve verify_jwt=true, save fresh rollback source/version manifests and deploy only the four reconciled functions when authorized. Do not merge main to deploy edge functions or change website URLs.
5. Verify authorization rejection and one controlled authenticated generation without bypassing the DB publish gate. Keep any generated test content unpublished; confirm original response contracts and hosted URLs. Verify no Lovable gateway calls remain in the four migrated functions.
6. Update local master Brain and Supabase mirror with tested model, deployed versions, QA result and rollback pointer. Preserve historical records and supersession links.

## Existing limitations deliberately preserved

- Social image generation is a nine-image batch using existing fixed aug23-31 storage keys, PNG path/content-type handling and upsert behavior. Do not invoke it casually: it can overwrite existing images. MIME/path modernization is separate scope.
- Existing image helpers fall back on 400/404/429; successful HTTP response without image tries later models. Full funded runtime behavior is unverified.
- Cluster publish/database behavior and storage fallback are unchanged; a new image provider does not resolve every prior daily-cluster scheduling/completion issue.
- Publishing this branch is not deploying Supabase functions. No main merge or production deploy occurred in recovery.
