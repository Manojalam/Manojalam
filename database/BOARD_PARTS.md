# Board saves in separate parts

Apply `migrations/006_board_parts.sql` in the existing Supabase project's SQL
Editor **before deploying this client**. It supports both the original owner-only
schema and the optional collaboration migration, preserving existing access rules.
The migration is repeatable. It creates storage
and RPC functions without rewriting existing boards.

On the first changed save, the server atomically splits the existing cloud nodes
into `board_parts`, applies the submitted changes, and replaces `boards.content`
with a small manifest. Each object has a text/template `body` and a separate
`layout` column. Arranging objects only writes layout; editing one object's text
only writes that object's body. The manifest contains object order and the other
board settings/edges. Deleting objects removes their parts in the same transaction.

The client keeps full, self-contained content for rendering, local recovery,
downloads, imports, and named snapshots. Cloud readers reconstruct the manifest
and parts from a single database snapshot. Image files keep the existing private
image-storage flow. Template discovery reads settings from either format.

## Deployment and rollback

1. Back up the database using the normal project backup process.
2. Run migration 006 and verify `read_board_parts` and `save_board_parts` exist.
3. Deploy the client; use a disposable board to check moving, resizing, editing,
   adding/deleting objects, reload, download/import, and shared viewer access.
4. Then verify the affected board can save and reload with the same object text.

Do not deploy this client before the migration: missing RPCs intentionally surface
an actionable error instead of silently resuming whole-board uploads. Old open
clients cannot overwrite a board already converted to parts. They must download
any unsynced recovery copy, update the application, and reconcile that copy.

After any board converts, **do not roll back to a client without the parts reader**.
Do not delete `board_parts` or replace manifests with empty nodes. A rollback must
retain the reader or first reconstruct complete legacy content in a reviewed
database migration. The RPC's owner must be the normal trusted migration role;
it checks board membership before locking or writing. Authenticated clients have
read-only table access; writes go through the revision-checked RPC.

## Failure investigation

Saves log only operation name, client mutation ID, request size, changed-object
count, elapsed time, browser online state, and database error code. No board text,
credentials, or request body is logged. Correlate that timestamp with Supabase's
API/Postgres logs to identify timeouts, lock waits, or transport errors. Browser
online state alone does not prove that Supabase is reachable.

`57014` is a database cancellation; `Failed to fetch` means no usable HTTP response
was received. Neither message establishes a single root cause. Retrying an
identical request uses the same mutation ID, so a committed save whose response
was lost is acknowledged without another write. A different cloud revision
produces `40001`, preserving the local recovery copy instead of overwriting it.
If edits change after an ambiguous response and the cloud advanced, reconcile
the cloud and the downloaded recovery copy before continuing; do not force-save.

## Verification

Install the isolated SQL test dependency if missing:
`npm install --prefix .tmp/image-storage-db @electric-sql/pglite`.
Run `node scripts/run-board-parts-tests.mjs`, TypeScript checking, and the production
build. SQL tests exercise migration retries, legacy conversion, access control,
atomic rollback, unchanged text bodies during arrangement, stale revisions,
lost-response retries, object add/delete/order, and old-client overwrite rejection.
Client tests execute the storage module against those SQL functions, including
selection/measurement no-ops and explicit editor revision isolation.
