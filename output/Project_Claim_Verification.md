# Project claim verification

## DSA Club

| Claim | Status | Resume treatment |
|---|---|---|
| Next.js, React, TypeScript, MongoDB/Mongoose, Auth.js, Tailwind | Verified in repository dependencies and source | Included in stack. |
| Personalized planning from goals, company targets, and available time | Verified in onboarding inputs and planning services; plan length is configurable rather than a universal 7–30-day promise | Described as personalized plans based on learner goals and available time. |
| Learning-event records and mastery evidence | Verified: learning events carry idempotency keys; projections score independent solves, hints, skips, and confidence; projection rebuild code and tests exist | Called event-based mastery tracking with rebuildable progress projections. Avoided claiming that the entire application is event-sourced. |
| Atomic practice/review operations | Verified in the command service and MongoDB transaction tests | Not expanded into a durability or global consistency guarantee. |
| BroadcastChannel and fallback | Verified in src/components/sync/learner-sync-context.tsx; storage-event fallback exists | Included as cross-tab learner updates, without claiming guaranteed consistency. |
| One-hour in-memory curriculum cache | Verified in src/features/content/services/curriculum-cache.ts | Included as in-process caching; no distributed-cache or performance claim. |
| 896 passing integration tests | README badge states 850+ tests, but no full test run was performed in this review; README claim and exact number were not revalidated | Omitted. |
| AI mentor | OpenAI-compatible streaming endpoint and provider configuration exist in source; exact active provider depends on environment | Not described as a direct OpenAI project or affiliation. |
| Cross-tab state “consistency” or exactly-once delivery | Broadcast signals trigger refresh; no guarantee of authoritative consistency or exactly-once external delivery was established | Rewritten to “cross-tab learner updates”; no exactly-once claim. |

## Upwrite

| Claim | Status | Resume treatment |
|---|---|---|
| React 19, TypeScript, Node.js, Express, MongoDB, Redux Toolkit, React Router, Tailwind, Framer Motion, Unified/remark packages | Verified in package manifests | Relevant items included; versions omitted for readability. |
| Layered route/validation/controller/service/model backend | Verified in source layout and API routes | Included in concise backend architecture bullet. |
| JWT refresh rotation, hashed refresh-token persistence, HTTP-only cookie, session revocation, security events | Verified in auth service, token utilities, auth controller, models | Included without “completely secure” language. Password reset is explicitly unfinished; full lifecycle/MFA enforcement claims omitted. |
| Helmet, CORS allowlist, request rate limits | Verified; configured fixed-window express-rate-limit, not an adaptive sliding-window algorithm | Sliding-window wording rejected. |
| CSS Custom Highlight API | Verified through CSS.highlights and Highlight in the reader notebook | Included. |
| AST-driven Markdown rendering | Markdown uses ReactMarkdown, remark GFM, rehype highlighting and heading utilities; avoid implying an entirely custom AST reader pipeline | Not claimed. |
| Timestamped reading progress and stale-write protection | Verified in client reader hook, Zod input schema, and conditional MongoDB upsert | Included as rejecting stale updates. |
| Account-level isolation of article drafts | Not verified: draft keys are article-scoped and new-draft key is not user-scoped | Omitted. |
| Redux normalized entity state | No entity-normalization layer found; RTK Query caching exists | Omitted. |
| OpenRouter, optional Gemini, deterministic local fallback | Verified in AI service; Gemini is conditional on allowFallback; local extraction is heuristic and is not equivalent AI | Described as optional fallback and local extraction. |
| SHA-256 response-keyed in-memory TTL cache | Verified: 24-hour provider response TTL and 5-minute local-fallback TTL; cache is per server process | Included without distributed-cache or latency/cost-savings claims. |
| Structured AI response validation | Request schema is validated; generated flashcards are parsed/filtered client-side, not a universal server-side response-schema guarantee | No claim of universally schema-validated AI output. |
| 15+ API groups | Router mounts more than 15 groups, but the count adds little value and has no impact evidence | Omitted. |
| Sub-50ms p95, 60 FPS, 65% API-call reduction | No benchmark/profile/instrumentation evidence supplied | Omitted. |

## Attendance Management System

The source repository was not available in this workspace. Stack and feature summary are candidate-provided in the original resume: Node.js, Express, MongoDB, WebSocket, REST APIs, attendance/class history/teacher-profile endpoints, and an analytics dashboard. No concurrency, load, latency, or adoption metrics are used.

## Industrial Training

The original resume identifies the May-July 2026 Internshala program as remote Industrial Training and lists JWT auth, REST APIs, MongoDB, Cloudinary, WebSocket, OpenRouter, and Gemini work. The resume now attributes the training to Internshala as provider, not employer. The three-module auth flow and 15+ API count are candidate-provided resume claims and were not independently checked against a training repository or credential.

## Candidate-provided facts needing confirmation

- CGPA 8.2/10, degree dates 2024–2028, and expected graduation in 2028.
- Internshala training provider, May–July 2026, Remote, and listed topics.
- Current LeetCode C++ count: the pasted snapshot reported 491; live profile could not be rechecked.
- Attendance project implementation and any public repository/demo link.
- Polar Next.js payment-flow implementation: included as a skill based on candidate description; no Redline repository was supplied for independent verification.
- No official certificate was confirmed, so none is listed.
