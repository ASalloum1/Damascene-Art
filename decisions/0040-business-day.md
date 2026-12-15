# 0040. Use the site calendar for staff reports

- **Status:** Accepted on 2026-12-15
- **Scope:** Staff financial reports, treasury statements and counts, dashboards, stock logs, restock comparisons and the Admin requests log.

## Context

At 00:30 on December 16 in Damascus, the UTC date is still December 15. A browser could request December 16 while the API grouped the sale under December 15. This also moved sales into the wrong month and cash into the wrong opening balance. [ADR 0013](0013-daily-financial-reports-and-cash-counts.md) used the application timezone for local days. This decision replaces that part of ADR 0013.

## Decision

The backend owns the business day. [BusinessDay](../backend/app/Support/BusinessDay.php) reads the existing site timezone from [the application configuration](../backend/config/app.php). Laravel and stored timestamps stay in UTC.

Compute each boundary on the site calendar, then convert it to UTC for the database. Include the first midnight and exclude the midnight after the last date. A month begins at the first midnight of its first day. Current treasury statements stop at one captured instant across sites. The settlement history uses the selected period, while receivable balances remain cumulative through the report instant.

An unfiltered report asks the API for today. Staff clients use the returned dates for controls, presets, ledger groups and cash-count links. Explicit dates are site calendar dates. The requests log keeps its Saturday week and uses the same calendar when grouping rows or switching between weeks and months.

## Consequences

Staff in different timezones see the same business day. Historical reports can reassign early-morning events to a different day or month without rewriting transactions, cash counts or their saved balances. Deploy the API before the clients that omit dates and read the new fields.

## Alternatives rejected

- **Change Laravel's timezone.** This would also change how unrelated code interprets stored timestamps.
- **Compute today on each device.** A wrong clock or a different device timezone can select a different period.
- **Apply a fixed offset in SQL.** This loses historical timezone rules and makes the queries database-specific.
