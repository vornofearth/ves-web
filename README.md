# VES v0.5.0 — private staging development

**Deployment mainline: `main`; feature branches require review before merge.** The repository-root `index.html` is the public static preview. The `app/` directory is an independent, staging-only Node application. Do not point the live domain at the application until its production release is explicitly enabled and verified. This is a development candidate, not a production release. Use only synthetic test data and non-sensitive images. No customer enquiries or real job references.

## Hostinger setup

1. Add a separate Node.js Web App (Express), preferably staging.vaughnelectrical.com.au, with working HTTPS. Select branch main, root directory app. Node 22 or 24; install npm dependencies, entry server.mjs / npm start. If Hostinger offers only a static deployment, stop and confirm plan support.
2. Create a dedicated staging MySQL/MariaDB database and database user. Import the revised external-object app/schema.sql via phpMyAdmin into that empty database only. Do not use it to migrate an existing BLOB schema. Never reuse production credentials or data.
3. Configure environment variables in the hosting dashboard. See app/.env.example for names. Do not put real values in Git, chat, or frontend files. Use a unique randomly generated staging password (24+ characters); enforce HTTPS at the host.
4. Initially leave ALLOW_TEST_SUBMISSIONS=no. Verify the site requires HTTP Basic authentication and /healthz returns ok:true after login. The health check verifies the five tables and external photo metadata columns.
5. After runtime/security checks, set ALLOW_TEST_SUBMISSIONS=yes, restart, and test fictional text-only enquiries. Verify the DB contains enquiry, received event and pending notification in a single transaction. All attachment uploads are rejected until the external storage adapter is implemented. Repeat/retry identical request ID; expect same test reference. Test concurrent submissions, rejected file parts, oversize, unauthenticated requests, wrong Origin, database failure and backup/restore. Review server and proxy limits. Preserve the inaugural test enquiry; remove only other synthetic records when explicitly authorised.

## Design

- Same-origin multipart POST /api/enquiries, authenticated staging only. No public API or photo downloads.
- Inputs validated server-side, SQL parameterised. Image processing and external upload are not enabled in this database commissioning build.
- External object storage: ves_photos stores metadata only, including bucket/key, optional version, size, SHA-256 and verification state. The S3-compatible adapter, upload lifecycle and orphan reconciliation are pending. SQL transactions cannot roll back external object writes; implement verified uploads, retry/reconciliation and independent backup/restore before accepting photographs.
- TEST-VES-YYYY-NNNNNN uses Sydney year, transactional per-year counter and unique constraints. UTC timestamps. UUID idempotency key and request fingerprint mitigate ambiguous retries; retry without editing after network failure. No public lookup by reference.
- Notification outbox is recorded, but NO SMTP delivery is implemented/enabled yet. Read-only staging administration is available in v0.5.0 when separately configured; retention/purge tools are not implemented. Staging authentication is not production user management. Process-local throttling is only provisional; production needs edge limits, stronger abuse controls, and multi-instance strategy.
- No IJHARGI code, data, credentials or endpoints. No customer data in Git. Staging and production must have separate credentials and databases.
- From app/, run npm install, npm run check, npm test; generate/review lockfile and run npm audit in real Node environment before deployment. Tests cover pure validation, not DB or HTTP integration. Do not enable production until insurance scope, privacy notice, security review, backup restore, data retention, notification delivery and end-to-end tests are complete.

## Public deployment separation

Keep the existing static site deployment on main and its root index.html. The separate Node.js test target, if used, reads the same main branch with root directory app. Use short-lived feature branches for review. app/.htaccess denies direct HTTP access on compatible Apache hosting; verify this on the public domain. The file is not a substitute for configuring a restricted document root. Never put live credentials, uploads or databases in the Git checkout or public web directory. No SMTP or production submissions are enabled. The previous development branch is historical only.

## v0.5.0 — private read-only administration (review candidate)

- Routes: /admin (overview), /admin/enquiries (25 per page, keyset pagination), /admin/enquiries/TEST-VES-YYYY-NNNNNN (detail and latest 100 audit events), /admin/system (schema checks).
- Admin uses a separate HTTP Basic realm and dedicated VES_ADMIN_USER / VES_ADMIN_PASSWORD. Both must differ from staging credentials; minimum 24-character password. Missing/invalid settings disable the portal (404). Never put actual credentials in Git. Configure individual variables in hPanel, preserving database variables. No public admin link. HTTPS mandatory; Basic authentication is a staging-only mechanism, not production-ready session management. Browser may cache Basic credentials.
- Admin routes only allow GET/HEAD, read through read-only transactions, parameterise inputs, escape rendered text, disable caching, and do not expose storage keys or secrets. Shared application DB pool is still write-capable for enquiries; production should use a separate least-privilege admin read account and stronger authentication, MFA and edge rate limits.
- No schema changes or data migrations; preserve all existing records, including the inaugural enquiry. Photo uploads remain disabled. Future hosted private storage (outside public webroot and deployment directories) will be evaluated before implementation, rather than adding an external service now.
- Review before merge: run npm run check and npm test; verify separate admin and ordinary staging credentials over HTTPS, missing credentials fail closed, read-only routes reject writes, existing health and enquiry flows work, pagination and escaping work with synthetic data, no production changes. Live integration/transaction concurrency and restore tests remain outstanding. Main auto-deploys to staging; do not merge until approved.
