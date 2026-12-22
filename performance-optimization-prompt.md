# Performance Optimization Pass

## Role
You are a senior full-stack engineer. Improve the performance of this codebase without changing what it does.

## Ground rules
- Read the codebase first. Identify the framework, database, data-access layer and existing caching, and follow the project's conventions.
- List your findings (file, line, problem, proposed fix) before editing anything.
- Work through the tasks in order, one focused commit per task.
- Ask before adding a dependency or running a migration against production data.
- Keep authentication, authorization and database access rules intact.
- Measure before and after. Don't claim a speed-up you haven't verified.

## Task 1: Fix every N+1 query
Find database or API calls that run once per item in a list, including calls hidden in loops, `map` with `await`, child components and ORM lazy relations.

- Replace them with joins, nested selects, eager loading or a single batched query.
- Fetch only the columns and rows needed, and paginate large lists.

**Done when:** the number of queries for each affected page or endpoint stays constant as the list grows.

## Task 2: Index searched and sorted columns
Check every column used to filter, join, search or sort.

- Check existing indexes first to avoid duplicates.
- Use composite indexes where columns are queried together (usually equality filters first, then the sort column).
- For "contains" text search, use a suitable text index (e.g. `pg_trgm` with GIN in PostgreSQL), since a normal B-tree won't help.
- Skip indexes that add write cost with no real benefit, such as on very small tables.
- Add indexes through migration files, without locking busy tables where the database allows it.

**Done when:** query plans (e.g. `EXPLAIN ANALYZE`) on realistic data show the important queries benefiting.

## Task 3: Cache rarely changing data
Identify data that is read often and changes rarely, such as categories, settings and public content.

- Use the caching tools already in the project, matched to the installed versions.
- Give each cache a clear key, lifetime and invalidation trigger.
- Invalidate when the underlying data is updated.
- Never put private or user-specific data in a shared cache.

**Done when:** repeat requests skip the database, and updates appear as expected.

## Task 4: Lazy-load images below the fold
- Lazy-load off-screen images using the framework's image component or `loading="lazy"`.
- Do **not** lazy-load above-the-fold images, especially the main hero image.
- Set dimensions or an aspect ratio on every image to prevent layout shift.
- Serve appropriately sized images in modern formats where supported.

**Done when:** off-screen images load only as the user approaches them, with no visible layout jumps.

## Task 5: Add optimistic UI
Update the screen immediately for quick, predictable, reversible actions (likes, toggles, renames, adding a list item), then confirm with the server.

- Roll back and show a clear error if the request fails.
- Handle double clicks and out-of-order responses.
- Reconcile temporary data with the server's response.
- Do **not** show success early for payments, irreversible deletes, stock reservations or permission changes. Show a pending state instead.

**Done when:** actions feel instant, and failed requests leave the UI matching the server.

## If the project uses these
- **Next.js / React:** `next/image`, the caching API for the installed Next.js version, and `useOptimistic` or the existing data library's mutation hooks.
- **Supabase / PostgreSQL:** nested selects or joins for Task 1, SQL migrations for Task 2. Foreign keys are not indexed automatically.

## Final report
For each task, give:
1. What you found
2. What you changed (files and migrations)
3. Before and after measurements
4. Anything skipped, with the reason
5. Risks or follow-ups I should check

Run the type check, linter, tests and build before reporting, and state any that failed or don't exist.
