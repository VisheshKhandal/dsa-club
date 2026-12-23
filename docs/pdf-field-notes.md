# Full PDF Field Notes: operation and maintenance

The reader now opens complete original PDFs. The former extracted-page/WebP pipeline, its page-image API and section access restrictions have been removed. Topic notebooks stay inside existing Topic, Pattern, Mission, Problem and Review workspaces; there is no learner PDF-library sidebar.

## What learners open

Go to **Learn → Topics → a topic → Field Notes → Read PDF**. A topic's own original PDF is primary: Arrays has its 26-page Arrays PDF, Strings its 26-page Strings PDF, BST its 30-page BST PDF, Recursion its 29-page PDF, Sorting its 26-page PDF, and so on. Supporting pattern notebooks are separate complete documents. The generated [document list](../content/notebooks/documents.md) identifies every source and association.

There are 24 unique learner PDFs and 1,224 complete learner pages. The supplied sources contain no standalone Heap, Graphs, Trie, Bit Manipulation, Segment Tree or Divide and Conquer PDF. The first four use the full Atlas, explicitly labelled **shared reference**. The last two reference the full Kadane notebook's interval-merge material. The UI explains this source gap; it does not relabel these references as dedicated topic textbooks.

Every page of each attached book is available. Curated chapter guides are optional navigation/context, not a publishing gate. The source-quality notes remain visible, including clipped original pages; originals are never cropped or rewritten to conceal defects. Showing a whole source is not a claim that every page has an independently reviewed accessible description.

## Local setup

Use Node 22.13+ (verified with 22.18) and the repository's npm setup:

~~~powershell
npm ci
npm run notebooks:prepare
node --env-file=.env.local --import tsx scripts/notebooks/manage.ts local-publish
npm run dev
~~~

The first two reader commands are already completed in this workspace. Normal localhost uses the existing login and curriculum database, plus an explicitly activated private local catalog. Activation validates curriculum associations using read-only database queries and writes only local catalog files. Learner reading activity continues to use the normal configured database.

PDF.js is pinned to 6.5.438, using its official legacy compatibility build for both the library and worker. postinstall, predev and prebuild run prepare-reader.mjs, which copies the matching worker, fonts, CMaps and decoders into generated public/pdf-engine/<version>-legacy. No notebook bytes are stored there. This directory is ignored and recreated from the installed package. The generated engine-version module keeps the library/worker versions aligned. The reader loads these assets from the same origin, with no CDN dependency. See [Mozilla's PDF.js display-layer documentation](https://mozilla.github.io/pdf.js/getting_started/).

Optional inventory tools use the pinned pypdf dependency:

~~~powershell
python -m venv .notebooks/venv
.notebooks/venv/Scripts/python -m pip install -r scripts/notebooks/requirements.txt
.notebooks/venv/Scripts/python scripts/notebooks/inventory.py
.notebooks/venv/Scripts/python scripts/notebooks/report.py
~~~

Inventory reads original checksums, page counts and URL annotations. It never renders page images, rewrites PDFs, executes document actions or uploads anything. Pillow, pypdfium2 and PyMuPDF are not dependencies of the replacement workflow.

## Source catalog and editions

content/notebooks/mappings.json (schemaVersion 2) is authoritative. Each document records its stable identity, original source path, SHA-256, byte size, page count, author, language, associations, access/download policy, chapter guides, known defects and legacy IDs. Topic roles are primary, supporting or shared. Mission associations require the exact slug and stage key. Keep the existing canonical topic slugs; Tree, Binary Tree and BST are separate current topics.

prepare copies only each original PDF to .notebooks/documents/<id>/<sourceHash>/original.pdf. It verifies source bytes first, skips an unchanged prepared file and refuses an immutable-version conflict. Temporary files are renamed only after a complete write. No server page images or page manifests are generated.

To add or update a notebook:

1. Preserve the original in sources/notebooks; retain older editions and exact duplicate copies.
2. Run inventory. Add a stable document identity and explicit associations to the catalog; inspect the real source and verify page count/hash/size.
3. Make the document's own topic association primary. Label cross-topic references truthfully. Native PDF outlines are read by the client; curated chapter explanations/recall prompts are optional editorial additions.
4. Normalize actual external problem URLs, then match published problems by source URL/external identifier. Never infer the internal app slug from the LeetCode slug.
5. Run prepare, then import/validate or local-publish. A changed PDF requires a new hash and immutable source object; an editorial catalog change creates a new mapping version.
6. Check the first and final source pages, contents, search and any important diagram/code pages in the reader.

The document ID is stable across editions. Edition IDs combine the source hash and mapping hash. Mongo publishing prepares a version, validates the complete original and its associations, then atomically switches the active pointer while retaining the previous version. Local publishing validates all documents before its atomic catalog switch. Failed validation keeps the previous active catalog.

~~~powershell
npm run notebooks:manage -- import
npm run notebooks:manage -- list
npm run notebooks:manage -- publish <id> <version>
npm run notebooks:manage -- rollback <id>
npm run notebooks:manage -- retire <id>
npm run notebooks:manage -- retry <id> <version>
~~~

manage.ts deliberately does not implicitly load .env.local. Supply the intended environment explicitly. Do not accidentally publish into a hosted database when intending a local preview. Studio → Field Notes lists complete-document versions, associations/guides, validation failures and unmatched links; admin-only actions support validation retry, activation, rollback and retirement.

For the normal development catalog:

~~~powershell
node --env-file=.env.local --import tsx scripts/notebooks/manage.ts local-publish
node --env-file=.env.local --import tsx scripts/notebooks/manage.ts local-rollback
node --import tsx scripts/notebooks/manage.ts local-retire
~~~

The default catalog root is .notebooks/full-pdf-catalog. It is used only by next dev. Production ignores it; NOTEBOOK_CATALOG=database opts out in development. The obsolete .notebooks/catalog-local section catalog is no longer read.

## Storage and access

NOTEBOOK_STORAGE=local and NOTEBOOK_STORAGE_ROOT=.notebooks/documents select private filesystem delivery. Keep this outside public and static server roots. Production filesystem use requires NOTEBOOK_LOCAL_PERSISTENT=true and a genuinely private persistent mount shared by all app instances. The default development folder is not a hosted/serverless storage solution.

For Cloudinary, configure NOTEBOOK_STORAGE=cloudinary and the existing CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET. The notebook-specific uploader uses raw/authenticated delivery and immutable object IDs. The ordinary Studio media uploader remains public and must not be used for protected notebooks.

External upload is an intentional, separately authorized operation:

~~~powershell
npm run notebooks:manage -- upload <id> <sourceHash> --confirm-external-publish
~~~

Only original.pdf is uploaded. The server signs a short-lived provider request, proxies bytes and forwards requested ranges. The browser never receives the signed provider URL. Verify unsigned denial and authenticated full/range delivery in the real account before a production release. No external upload or deployment was performed for this replacement.

Every metadata, PDF, byte-range, bookmark, practice-launch and download request authorizes the current published document on the server. Drafts, retired resources and the internal audit cannot resolve. Associated policies follow the existing core learning/practice entitlement; explicit checkpoint/track capabilities reuse the entitlement evaluator. Search filters the same authorized published documents and guides.

Responses use private, no-store and Vary: Cookie. Single/suffix byte ranges are supported; invalid/multipart ranges return 416 after authorization. Next image optimization is not involved. PDF.js renders original PDF bytes locally in its worker, virtualizes offscreen canvases, caps rendered canvas pixels and supports selectable text. XFA and document scripting/actions are not enabled; native links expose only safe HTTP(S) URLs and validated internal destinations.

The download action is disabled by default. Viewing intentionally delivers the original PDF bytes, which browsers can save; authorization controls access rather than providing copy protection.

Install document/reading/review indexes through the existing db:indexes migration in the intended database before multi-user rollout. Local activation does not modify hosted indexes.

## DSA Club intelligence and learning evidence

The reader's **Study Desk** supplies:

- Connected published topics, patterns and exact mission stages.
- Curated explanations/diagram descriptions and recall prompts at their actual source pages.
- Links on the current PDF page, plus all notebook problem references.
- Genuine local practice links, learner attempt status, assisted/unaided and outcome-source distinctions.
- Explicit external links for unmatched problems.

This is integrated curriculum/evidence support, not fabricated AI answers. No embeddings, automatic code translation, external PDF transmission or paid generation is introduced. Recall prompts and reading progress emit no successful recall, mastery, retention, solved result or checkpoint completion.

Problem Think remains unaided in its workspace. Whole-PDF exposure is conservatively tracked for actual active sessions matching the document's explicit problem associations or normalized source URLs. Practice launched from the Study Desk creates/resumes the real native session and sets its persistent editorialViewed evidence before navigation. It never starts an independent attempt and silently clears the help. The existing authoritative submission command preserves that evidence.

Review preserves its committed first answer before notes appear. Post-answer feedback does not become pre-answer help; immediate retries cannot erase the original miss or duplicate outcomes. Review scheduling remains in the existing command service.

## Reader state and migration

The reusable reader supports full/companion desktop layouts and a full-screen mobile layout, inner vertical scrolling, every source page, fit/zoom/rotation/brightness, native contents, document-wide search, page bookmarks, notebook saving, browser Back and focus restoration. Close returns to the original task immediately; pending writes survive unmount and a rapid reopen waits for them. Search works within the opened PDF and cancels stale queries.

A single full-document identity is used across Topic/Pattern/Mission contexts. Old section URLs are aliases to the whole original. Legacy position/bookmark records are migrated without losing valid source-page positions; pages outside a new edition fall back to page 1. The reading model retains its legacy sliceId field name only for data compatibility. It no longer represents restricted extracted slices.

## Verification

~~~powershell
python -m unittest discover -s scripts/notebooks -p test_inventory.py
npm run notebooks:test -- --testTimeout=30000 --hookTimeout=60000
npm run typecheck
npm run lint
npm run build
node --env-file=.env.local --import tsx scripts/notebooks/verify-topics.ts --local --url=http://localhost:3000
~~~

The last command is read-only: it checks every current topic, verifies each complete original hash/size and compares authenticated normal-localhost listings. It does not open reader metadata or write synthetic learner activity.

For isolated browser checks:

~~~powershell
# Optional read-only published CONTENT snapshot; no learner records.
node --env-file=.env.local --import tsx scripts/notebooks/catalog.ts --qa-snapshot
npx playwright install chromium
# Build with NOTEBOOK_QA_BUILD_DIR=.notebooks/full-pdf-build, then:
npm run notebooks:qa -- --production
npm run notebooks:e2e -- --timeout=600000
~~~

QA always replaces MONGODB_URI with a disposable local replica set and uses generated test credentials stored only in ignored .notebooks/qa-state.json. The development --local-catalog option instead exercises the private catalog with zero notebook database imports. NOTEBOOK_QA_PORT/NOTEBOOK_QA_URL select an alternate localhost port. Clean automated Next type references after stopping QA.

## Source preservation and remaining release work

Inventory: 26 original PDFs / 1,324 pages, including one exact Binary Search on Answers duplicate and one internal audit; 24 unique learner documents / 1,224 pages. All 27 original archive files (including README) and the complete backup retain their recorded hashes. The audit is never a learner document.

There are 570 distinct learner LeetCode URLs; the read-only catalog snapshot matches 112 to actual published app slugs, leaving 458 explicit external-only references. See document-report.json. No fake local problems were created.

Known original defects include clipped Kadane page 9, clipped Atlas page 13, several page-2 markers and Kadane page-7 layout concerns. They remain part of the requested complete originals with source-quality notes. Correct an edition at source, retain the old file/hash, and republish a new version.

The source archive is private in sources/notebooks. Legacy /DSA master URLs are denied locally. Already-deployed public files/CDN copies have not been inspected or removed; an authorized release must check and purge them as appropriate. Production protected upload, real-account provider/range checks, database activation and index migrations remain operator release steps.
