# Design patterns, AI, clean code and entrepreneurship additions

Added **15 verified book records** to the local database: four design-patterns books, four AI books, four clean-code/refactoring books, and three entrepreneurship books. Together with the earlier 79, the local catalog now contains **94 books**.

## Added titles

### Design patterns

- Design Patterns: Elements of Reusable Object-Oriented Software — Erich Gamma, Richard Helm, Ralph Johnson and John Vlissides.
- Game Programming Patterns — Robert Nystrom.
- Head First Design Patterns, second edition — Eric Freeman and Elisabeth Robson.
- Learning JavaScript Design Patterns, second edition — Addy Osmani.

### AI

- Artificial Intelligence: Foundations of Computational Agents, third edition — David L. Poole and Alan K. Mackworth.
- Deep Learning — Ian Goodfellow, Yoshua Bengio and Aaron Courville.
- Hands-On Machine Learning with Scikit-Learn, Keras, and TensorFlow, third edition — Aurélien Géron.
- Interpretable Machine Learning — Christoph Molnar.

### Clean code and refactoring

- Clean Code: A Handbook of Agile Software Craftsmanship — Robert C. Martin.
- Clean Architecture: A Craftsman's Guide to Software Structure and Design — Robert C. Martin.
- Refactoring: Improving the Design of Existing Code, second edition — Martin Fowler.
- Working Effectively with Legacy Code — Michael Feathers.

### Entrepreneurship

- The Lean Startup — Eric Ries.
- Zero to One — Peter Thiel and Blake Masters.
- Entrepreneurship and Innovation Toolkit — Lee A. Swanson.

## Sources and verification

- [Import CSV](../data/focused-books.csv).
- [Per-book provenance and access notes](../data/focused-books.provenance.json).
- [Reviewed selection](../data/focused-books.selection.json).

Book information was checked against author, publisher or institutional pages. Covers were verified with successful image responses. Exact-ISBN Open Library covers are used for Game Programming Patterns and Deep Learning; other covers are from the publisher, the institutional catalog, or an image explicitly linked by the author. No generic or generated covers were used.

The two O'Reilly listings were verified through the web reader; a direct HTTP client received 403, which is recorded honestly in provenance. Their public cover endpoints returned JPEG images successfully. Other source page titles were matched through direct HTTP verification. The title, description, ISBN and cover of each record refer to the specified edition. Unknown publication years and ISBNs were left blank.

Descriptions are original catalog summaries based on verified topic coverage, not copied book chapters. Titles include both freely readable works and commercial editions. A catalog record does **not** mean a commercial book is a free download or that a physical lending copy is owned. Every record links to its official author, publisher or institutional source; per-book access is recorded in provenance. No full book text was downloaded or redistributed, and cover-image ownership/open licensing is not claimed.

The focused batch was checked for title/ISBN collisions against the existing local catalog and imported transactionally. All 94 books are returned by the existing bounded catalog endpoint. No container rebuild was necessary because this batch changes data, not application code.

## Indexing and environment

At import time these 15 records were pending, alongside the previous 72 additions. Subsequent explicit maintenance indexed all 87: **all 94 local books are now ready**. See the [search relevance correction](SEARCH-RELEVANCE-FIX.md). No AI calls were made by the import itself, and search counters matched the pre-import snapshot. No staging/cloud data was changed.

```powershell
npm run books:import -- data/focused-books.csv --source 'Verified Author and Publisher Catalog' --dry-run
# DATABASE_URL must target the intended catalog with a controlled import identity.
npm run books:import -- data/focused-books.csv --source 'Verified Author and Publisher Catalog'
```
