# VES v0.4.0 — private staging development

**Single mainline: `main`.** The repository-root `index.html` is the public static preview. The `app/` directory is an independent, staging-only Node application. Do not point the live domain at the application until its production release is explicitly enabled and verified. This is a development candidate, not a production release. Use only synthetic test data and non-sensitive images. No customer enquiries or real job references.

## Hostinger setup

1. Add a separate Node.js Web App (Express), preferably staging.vaughnelectrical.com.au, with working HTTPS. Select branch main, root directory app. Node 22 or 24; install npm dependencies, entry server.mjs / npm start. If Hostinger offers only a static deployment, stop and confirm plan support.
2. Create a dedicated staging MySQL/MariaDB database and database user. Import app/schema.sql via phpMyAdmin into that database only. Never reuse production credentials or data.
3. Configure environment variables in the hosting dashboard. See app/.env.example for names. Do not put real values in Git, chat, or frontend files. Use a unique randomly generated staging password (24+ characters); enforce HTTPS at the host.
4. Initially leave ALLOW_TEST_SUBMISSIONS=no. Verify the site requires HTTP Basic authentication and /healthz returns ok:true after login. Check that the DB permits a packet larger than 4 MiB, preferably at least 16 MiB.
5. Set ALLOW_TEST_SUBMISSIONS=yes, restart, and test fictitious enquiries. Verify the DB contains enquiry, attachments, received event and pending notification in a single transaction. Repeat/retry identical request ID; expect same test reference. Test concurrent submissions, malformed uploads, oversize, unauthenticated requests, wrong Origin, database failure and backup/restore. Review server and proxy limits. Remove test data when finished.

## Design

- Same-origin multipart POST /api/enquiries, authenticated staging only. No public API or photo downloads.
- Inputs validated server-side, SQL parameterised. Sharp decodes JPEG/PNG/WebP, rejects multi-frame and excessive pixels, resizes and re-encodes JPEG without metadata. Original filenames and raw originals are not persisted. HEIC not supported yet; limits are provisional.
- Database BLOB attachments are intentionally used to make enquiry + photos + event + notification intent atomic, independent of app redeploys. This is a deliberate staging choice, not a promise of long-term storage suitability. Evaluate object storage as volume grows.
- TEST-VES-YYYY-NNNNNN uses Sydney year, transactional per-year counter and unique constraints. UTC timestamps. UUID idempotency key and request fingerprint mitigate ambiguous retries; retry without editing after network failure. No public lookup by reference.
- Notification outbox is recorded, but NO SMTP delivery is implemented/enabled yet. Admin access and retention/purge tools not yet implemented. Staging authentication is not production user management. Process-local throttling is only provisional; production needs edge limits, stronger abuse controls, and multi-instance strategy.
- No IJHARGI code, data, credentials or endpoints. No customer data in Git. Staging and production must have separate credentials and databases.
- From app/, run npm install, npm run check, npm test; generate/review lockfile and run npm audit in real Node environment before deployment. Tests cover pure validation, not DB or HTTP integration. Do not enable production until insurance scope, privacy notice, security review, backup restore, data retention, notification delivery and end-to-end tests are complete.

## Public deployment separation

Keep the existing static site deployment on main and its root index.html. The separate Node.js test target, if used, reads the same main branch with root directory app. No long-lived development branch is needed. app/.htaccess denies direct HTTP access on compatible Apache hosting; verify this on the public domain. The file is not a substitute for configuring a restricted document root. Never put live credentials, uploads or databases in the Git checkout or public web directory. No SMTP or production submissions are enabled. The previous development branch is historical only.
