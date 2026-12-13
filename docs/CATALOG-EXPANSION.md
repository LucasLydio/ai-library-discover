# Verified technology catalog import

## Result

Imported **72 additional books** from the University of Minnesota / Open Education Network's [Open Textbook Library](https://open.umn.edu/opentextbooks/subjects/3), bringing the local catalog from seven to **79**. The original seven records and their embeddings were preserved. Re-importing the new CSV inserted zero duplicates.

Topics include programming languages, algorithms/data structures, database design, networking, operating systems, concurrency, embedded systems, computer architecture, accessibility, software engineering, cryptography, robotics, AI, and data science.

This was a local database import and local web-container rebuild, not a staging/cloud deployment. The catalog API's bounded initial result limit was raised from 24 to 100 so all 79 books can be browsed. Pagination should replace this bounded initial list when the catalog grows beyond 100.

## Deliverables

- [Validated import CSV](../data/open-tech-books.csv): real titles, attributed authors, source descriptions, curated subject tags, ISBNs where available, institutional source links, and verified covers.
- [Per-book provenance](../data/open-tech-books.provenance.json): verification timestamp, matching page heading, metadata API link, permanent cover URL, response status/type, book license, copyright year, publishers and catalog-provided reading links.
- [Reviewed technology selection](../data/otl-selection.json): 76 candidate IDs and topic tags. Four were rejected for absent/placeholder covers: Java with BlueJ Part 2, Computer Systems Security: Planning for Success, Beyond Coding, and Programming Differential Privacy.

## Verification scope

1. Public Computer Science records acquired through the [institution's documented API](https://open.umn.edu/opentextbooks/api-docs/index.html).
2. English-language records with attributed authors selected for computing relevance; previously imported works were excluded from the selection.
3. Each selected institutional book page fetched as HTML; its heading checked against the source title.
4. Each accepted book's non-placeholder cover fetched successfully with an image content type and a nonempty image response.
5. Permanent cover representations chosen from the book page. Expiring signed social-image URLs were rejected. Redirect destinations may expire, so the stored URL is the permanent institutional redirect URL, not the temporary storage destination.
6. Source descriptions retained as catalog metadata with markup removed. Very long descriptions shortened at a sentence boundary. Subject tags were curated from the verified book's topic/title and source subjects, not classified by AI.
7. CSV validation, ISBN checks, title-collision checks against the original local catalog, transactional import, repeat-import idempotence and database completeness checks passed.

The catalog metadata is [CC0 according to the institution](https://open.umn.edu/opentextbooks/discovery). This does not make the underlying books or cover art CC0: individual book licenses are recorded in the provenance file. Covers are linked from the institutional host, not downloaded/relicensed as project assets. No full book text or faculty reviews were imported. Publisher download availability and every statement in the source descriptions were not independently audited; institutional metadata is the authority for this import.

Publication year was left blank when only a copyright year was available. The latter is preserved separately in provenance rather than presented as a verified publication date. No missing authors, dates, covers, or book descriptions were invented.

## Repeat the import

```powershell
$env:DATABASE_URL = 'postgresql://library:library-local-only@127.0.0.1:5434/library'
npm run books:import -- data/open-tech-books.csv --source 'Open Textbook Library' --dry-run
npm run books:import -- data/open-tech-books.csv --source 'Open Textbook Library'
```

The above administrator credential is for the existing local development database only. Do not use it for the website or cloud deployment.

To refresh public-source verification explicitly:

```powershell
node db/collect-otl-candidates.mjs
node db/verify-otl-selection.mjs
```

These commands use public HTTP sources, not AI. They prepare data files and provenance but do not import automatically. Failed candidates are recorded, not silently substituted. Catalog records may change or disappear over time; review refreshed output before importing changes.

## Indexing boundary

At this import's completion the database had seven ready books and 72 pending books. Subsequent focused additions and indexing maintenance have brought the local catalog to **94 ready books**; see the [search relevance correction](SEARCH-RELEVANCE-FIX.md). No embedding requests, model calls or paid searches were made by this import itself; web usage counters were checked against the pre-import snapshot and remained unchanged.

Indexing the new books is a separate next step with an explicit batch allowance and a currently valid provider key. Do not confuse the manual index-job allowance with the per-reader discovery quota. Indexing does not generate catalog facts; it generates vectors from the already imported metadata.
