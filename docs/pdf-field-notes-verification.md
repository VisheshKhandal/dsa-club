# Field Notes verification and release content

Verified on 2026-11-02 in the existing project. No deployment, hosted database write, Cloudinary upload, billing change or external publication was performed.

## Source and content coverage

The inventory has 26 PDFs / 1,324 source pages, 24 unique learner documents, one exact duplicate and one internal audit. All 1,224 unique learner pages have private manifests and 640/1200/2000 WebP variants. Originals, both duplicates and the audit were preserved byte-for-byte outside public, with 27 file hashes recorded in source-preservation.json.

34 approved slices cover 35 distinct pages and all 24 canonical topics. This table is activated in the private catalog used by the normal localhost app and QA; the hosted deployment has not been published. All other 1,189 unique learner pages remain unpublished pending section, layout and accessibility review.

| Notebook | Approved slices (original source pages) |
| --- | --- |
| Arrays | Choose the array invariant (3); Array memory: index to address (4) |
| Binary Search on Answers | Search ordered candidate answers (3) |
| Fixed-size Sliding Window | Define a fixed window (3) |
| Hashing & Frequency Maps | Remember keys instead of scanning again (3) |
| Kadane's Algorithm | Contiguous means no gaps (3); Kadane recurrence desk card (5); Kadane trace: restart at index three (6); Segment summaries: combine two intervals (28) |
| Prefix & Suffix | Recognize repeated range work (3) |
| Prefix Sum + Hash Map | Prefix states live at boundaries (3) |
| Sorting + Two Pointers | Order eliminates impossible partners (3) |
| 34 Core Interview Patterns · Atlas | Pattern Atlas: arrays and search (3); Hash lookup: processed history (12); Kadane: recognize, trace and implement (32-33); Bitwise state (67); Heap selection (97); Trie prefix sharing (122); Graph discovery (127) |
| Backtracking · supporting module | Recognize a decision tree (3) |
| Binary Search | Recognize the candidate space (3) |
| Binary Trees | Distinguish tree shapes (3) |
| Binary Search Trees | Ancestors constrain whole subtrees (3) |
| Dynamic Programming | Define sufficient memo state (3) |
| C++ Fundamentals · supporting module | C++ arithmetic and widening (5) |
| Greedy Algorithms | Try to disprove the local rule (3) |
| Hashing | Choose key and payload (3) |
| Linked Lists | Separate identity, shape and ownership (3) |
| Queues | Choose frontier order (3) |
| Recursion · supporting module | The four-part recursive contract (3) |
| Sliding Window | Choose safe boundary movements (3) |
| Sorting · supporting module | Choose the amount of order needed (3) |
| Stacks | Ask what the top waits for (3) |
| Strings | Choose the string invariant (3) |

112 of 570 distinct learner LeetCode URLs match existing published problems; 458 retain an external-only fallback. The report lists exact actual internal slugs. No local problem was invented.

## Checks

- Python pipeline: 3 tests passed; unchanged full-library render rerun skipped all 24 documents, with no render failures.
- Notebook tests: 44 passed (19 database/API tests plus 25 canonical-topic coverage regressions). Includes the private normal-localhost catalog, stable IDs through later database import, activation failure/rollback, ID serialization, immutable first answers, duplicate review commands, assistance, protected assets and bookmarks.
- Actual normal localhost:3000: all 24 published topics returned matching authenticated, private/no-store section listings. Every mapped page's reviewed description and all three WebP variants were checked. This read-only verification wrote no learner or publishing records. The previous empty database is no longer a prerequisite for development viewing; local-publish explicitly activates the private file catalog.
- Full project suite: 866 tests passed; 5 suites failed during loading with the existing next-auth import of next/server (extension resolution). The same five failures reproduced against an untouched HEAD snapshot using the same environment.
- Browser suite: all 14 desktop/phone acceptance scenarios passed against a local production build. After correcting image remounting on presentation changes, all 4 affected desktop/phone reader and dense-code checks passed again, and the final companion, expanded and phone screenshots were visually inspected. Earlier development runs exposed/fixed the Review id contract and rapid close/reopen history race; cold/HMR navigation also interrupted development tests, so final acceptance uses production mode.
- Typecheck passed for the topic expansion. Feature lint passed. Normal lint passes with 10 existing hook/image warnings. The previously reported ClubIntelligenceCard apostrophes were corrected by separate concurrent work, which this task preserved.
- The final normal production build passed in `.notebooks/final-topics-build`, including lint/type validation, 94-page static generation and traces. Its emitted reader chunk contains the final scoped page-scroll helper. No original PDF, WebP, source-backup file or QA credential file was included in generated traces. This supersedes the earlier --no-lint-only result. No deployment occurred. Existing NextAuth/JOSE Edge API warnings are also present; the build exits successfully.
- npm ci --dry-run validated the repaired lockfile. Existing locked dependency versions were preserved; the pre-existing missing mongodb-memory-server entry and pinned Playwright tooling were added.

## Measured pilot behavior

The original Arrays memory diagram rendered at 619.39 x 876.81 CSS px in a 1440 x 1000 desktop viewport, and 363 x 513.64 CSS px in a 390 x 664 narrow-phone viewport. The 640/1200/2000 source variants are 50,324 / 119,366 / 228,998 bytes. The desktop initially selected 640; expanded presentation selected 1200; the high-density phone selected 1200; explicit zoom selected 2000.

Two local production-mode passes measured first-slice opening at 307-2,230 ms on desktop and 594-2,257 ms on phone. These include authenticated request work and local test-machine load; they are observations, not production latency guarantees. The one-page pilot requested only its metadata and the selected page variants, with no original PDF, other notebook pages or bulk library request.

Across all rendered learner pages, median / p95 bytes are 45,040 / 65,312 at 640, 109,284 / 162,728 at 1200, and 209,772 / 318,726 at 2000. Full private render storage is about 463 MB for all three image sizes. Dense code needs zoom; full-page images do not remove that need.

## Remaining authorized-release work

1. Obtain authorization for external publication, upload every required version through the authenticated raw Cloudinary path, test unsigned denial and signed server delivery in the real account, then import/validate/activate in the intended production database. Existing credentials have not been used to upload.
2. Remove old public source assets from deployment inputs and verify/purge any previously deployed/CDN-cached legacy URLs. Only the local archive move and local legacy-URL denial were verified.
3. Review additional sections/pages and diagram descriptions, correct the recorded clipped/placeholder source pages, and resolve the remaining external-only problems where genuine published matches become available. Current mapping review is explicitly Codex visual/editorial review, not external author certification.

See pdf-field-notes.md for setup, stages, policy, mapping maintenance, source defects and rollback.

## Topic expansion

All 24 canonical topic slugs are covered by 34 approved sections / 35 distinct source pages. Corrected the associations for Binary Search Tree, Tree, Recursion, Backtracking and Sorting Algorithms. Reviewed and activated Atlas pages 67 (bits), 97 (heap), 122 (trie), 127 (graph DFS), and Kadane page 28 (the merge contract supporting Segment Tree and Divide and Conquer). The latter is explicitly a summary-merge explanation, not a complete implementation tutorial. Full-page visual checks found no clipping on these five pages; original author/language are retained. The internal audit remains excluded.

The first expanded development browser run exposed cold-compile locator timeouts and a phone saved-page race; it was not a passing acceptance run. Test setup now avoids redirecting through an unrelated Learn page and warms the read-only listing before locator assertions. Image prefetch no longer changes reading position. Close returns immediately while its serialized save continues; reopening the same slice waits for that pending save, so slow delivery cannot trap the learner in the reader. Browser Back also flushes the last position. A later development pass reached and displayed the first 22 desktop topic readers but exposed the previous blocking close during HMR; the targeted rerun and phone results are recorded below.

Final topic checks:

- Narrow phone: all 24 topic pages opened their own reader, decoded their source image, closed and returned to the correct Topic URL in a complete passing matrix.
- Desktop: the initial matrix displayed the first 22 topic readers, then failed the closing assertion during slow save/HMR on Divide and Conquer. After the close fix, Divide and Conquer, Sorting Algorithms and Bit Manipulation passed their targeted reader/image/return matrix. This covers every canonical topic across the runs; it is not a claim that the initial full desktop matrix passed.
- Desktop and phone: the dense two-page Kadane slice restored page 33 and exposed native problem links successfully after the position fix.
- A dedicated desktop regression delayed reading-state POST requests by 1.5 seconds. Close completed within its 1-second assertion, and immediate reopen restored the new page after the pending save. Both final desktop rerun tests passed (1.2 minutes).
- Representative Heap, Graphs, Trie, Segment Tree and Sorting screenshots were captured on both viewports. The Heap and Graphs desktop screenshots were visually inspected and show the original paper, correct page/title/source/author/language and task context.

The development matrix was deliberately run with zero notebook database imports, exercising the same local file catalog as the normal app. The 24-topic phone loop took about 7 minutes on this loaded development machine; individual source image responses ranged from hundreds of milliseconds to several seconds, with HMR spikes. These are development observations, not hosted performance guarantees. Production storage/account delivery remains unverified until an authorized publishing operation.

The final production-mode local build passed all 6 follow-up browser scenarios (2.6 minutes): desktop/phone matrices for Heap, Trie, Segment Tree, Sorting Algorithms and Bit Manipulation; delayed-save immediate close/reopen on both viewports; and dense-page restoration on both viewports. Every matrix explicitly checks that the close button remains within the viewport after the image loads. Page jumps now scroll only the inner page viewport, preventing long mobile headings/close controls from being scrolled out of view. The final mobile Segment Tree screenshot was visually inspected. This QA run used a disposable local database and private local assets; it was not a production deployment or provider upload.

Final safety check: all 27 archived source files and their complete backup still match recorded SHA-256 hashes. The active catalog contains 24 learner documents, no audit, and approved material for every canonical topic. A scan of feature/source text found zero configured-secret values. Unrelated concurrent changes were preserved.
