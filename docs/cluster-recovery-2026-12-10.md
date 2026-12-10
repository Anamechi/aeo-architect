# Draft cluster recovery

Owner authorized repairing generation, completing the two missing articles, correcting citations and keeping every article unpublished.

## Backend repair

`generate-cluster` v24 returns HTTP 202 promptly and runs one bounded planning/article task through EdgeRuntime.waitUntil. Each next task starts a separate invocation. The durable plan, stable article IDs, checkpoints and renewable-by-next-request worker identity are stored in content_clusters.progress. An atomic, service-role-only SQL lease prevents overlapping workers. Requests during an active lease return already_running. Provider timeouts bound individual calls. Interrupted text saves, image uploads and FAQ saves can be resumed independently. Immutable article upserts preserve saved and owner-edited text. FAQ and link IDs are deterministic. Final links use fixed plan positions rather than unspecified database row ordering. A paused job returns to draft with an explicit progress._error, allowing the existing dashboard Generate button to resume. Hard runtime interruption can be resumed after its 180-second lease expires.

Current dashboard needs refresh to show background progress; no frontend or main deployment was performed. Completion of generation never publishes content or sets reviewed_by. Existing database publish gates remain intact.

## Evidence

- Recovered the same cluster 881bdf3a-77b7-43d0-a334-2fcfe633b4a5, retaining all four original post IDs, slugs and images. Added only two missing article rows.
- Six saved articles, six hosted JPEGs, 25 FAQs. All draft, published_at null. Private image previews inspected.
- Live overlapping requests returned queued and already_running in under one second each. Completed-cluster replay preserves article/FAQ content and record counts.
- Initial link replay exposed unordered MOFU selection. v24 fixes the target to the persisted plan. Existing 16 valid distinct links are preserved, no duplicate source-target pairs. New clusters produce the intended 13 links; replay with shuffled database order is tested.
- Existing 46 offline checks passed. Recovery tests cover deterministic IDs, interrupted text save, image-only retry, preserved legacy rows, QA replay, complete replay, shuffled link ordering, all-draft saves and stale lease rejection.
- Source citations are specific NIST, Microsoft Learn and Google Developers pages, not publisher homepages. Unsupported retention statistics and broad guarantees were removed from article/FAQ drafts. Before and after snapshots are in the local gemini-reconcile-evidence folder.
- Curated onboarding references apply only to onboarding topics. Other topics must use specific approved-domain pages returning HTTP200; homepages and unchecked redirects pause the job. This checks reachability, not semantic proof. Editorial claim review still matters.

## SEO scoring finding

The cluster generator previously left blog_posts.seo_score null and citations empty. The editor computes its checklist only on Check Score or save; it does not derive citation-array entries from inline links. Generator now saves actual checklist results and citations. This cluster was edited to satisfy the current checklist and all six save 100/100. The editor Check Score button independently confirmed 100 for the pillar.

This is the existing editor heuristic, not a Google ranking score or site performance score. Its title punctuation/year rule and H3 count are simplistic. PointsChecker also assumes title/meta/canonical/OG/schema checks without fetching rendered pages. Those broader score engines were inspected but not rewritten. A 100 does not verify source-claim support, originality, indexing, accessibility, Core Web Vitals or rankings. Drafts have not been published and do not represent a public search visibility improvement. No new automatic publishing policy or guaranteed ranking was introduced.

## Review

https://anamechimarketing.com/admin/clusters/881bdf3a-77b7-43d0-a334-2fcfe633b4a5

All editorial and image approval remains with Dr. Deanna. No publication occurred.
