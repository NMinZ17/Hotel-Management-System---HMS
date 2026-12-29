# Business SQL query catalog

Run the parameterized statements in [`queries.sql`](queries.sql) through the application database connection. Bind values as parameters; do not paste user input into SQL text. The seed command and expected demo dataset are documented in [`README.md`](README.md).

| ID | Purpose and system use | Inputs | Result columns / shape |
|---|---|---|---|
| Q01 | Find bookable room types; availability API | Check-in, check-out, guest count | One row per room type with available room count and base price |
| Q02 | Summarize invoices and collections by month; finance report | Start and exclusive end timestamps | One row per month with invoice count, subtotal, discount, tax, gross, and collected amount |
| Q03 | Find returning guests for loyalty reporting | Minimum completed-stay count | Guest ID, name, and email per matching guest |
| Q04 | Calculate occupied and total room nights by room type | Start date and exclusive end date | One row per room type with occupancy percentage |
| Q05 | Rank guests by paid invoice spend | Start and exclusive end timestamps | One row per guest with spend and dense rank |
| Q06 | Filter and paginate reservation summaries; admin reservation API | Optional status and guest ID, limit, offset | Reservation header, room count, date bounds, stay and folio IDs |
| Q07 | Show pending/in-progress housekeeping work | Start and exclusive end timestamps | Task, room number, status, schedule, and optional assignee |
| Q08 | Detect paid invoices whose payment total differs | No inputs | Mismatching invoice and payment totals; zero rows means reconciled |

The SQL file covers multi-table joins, aggregates, `EXISTS`, CTEs, window ranking, filtered pagination, and operational lookups. Full R01-R06 report outputs and expected values are in [`docs/evidence/w04/r01_r06_expected_results.md`](../docs/evidence/w04/r01_r06_expected_results.md). The frontend report screen and backend report endpoints are described in [`docs/release/database-report.md`](../docs/release/database-report.md).
