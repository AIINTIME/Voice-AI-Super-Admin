-- Database users and grants for the Super Admin application.
--
-- Run by the DBA, as the table owner (today: postgres), in Adminer or psql. Nothing here is run by the application.
-- The SaaS application keeps its own user and is not touched by anything in this file.
--
-- Two kinds of user:
--   1. The OWNER (today postgres). Runs migrations, and can change the structure of any table. Its URL is NOT put in the running server's
--      .env. For a migration on a server, run the migration command with DATABASE_URL set to the owner URL for that one command.
--   2. The APP user (sa_app below). The running Super Admin API uses it as DATABASE_URL. It can work with rows only: it cannot create,
--      alter or drop a table. On sa_audit_log it can only add rows and read them.
--
-- In development the existing postgres URL stays in DATABASE_URL. Use sa_app on every server.
--
-- ---------------------------------------------------------------------------------------------------------------------------------
-- 1. Create the app user. Use a long random password (not the one used for testing). In the URL, write "@" in the password as %40.
-- ---------------------------------------------------------------------------------------------------------------------------------
-- CREATE ROLE sa_app LOGIN PASSWORD 'PUT-A-LONG-RANDOM-PASSWORD-HERE';
-- GRANT CONNECT ON DATABASE your_database_name TO sa_app;
-- GRANT USAGE ON SCHEMA public TO sa_app;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 2. Tables the application owns: full row rights.
-- ---------------------------------------------------------------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON
  sa_auth_sessions, sa_support_tickets, sa_tenant_page_access,
  sa_llm_providers, sa_llm_models, sa_tenant_llm_allocations, sa_tenant_llm_provider_allocations,
  sa_stt_providers, sa_stt_provider_versions, sa_stt_models, sa_tenant_stt_allocations, sa_tenant_stt_provider_allocations,
  sa_tts_providers, sa_tts_provider_versions, sa_tts_models, sa_tenant_tts_allocations, sa_tenant_tts_provider_allocations,
  sa_kb_details, sa_tenant_agent_config, sa_tenant_access_caps, sa_tenant_data_retention, sa_tenant_concurrent_calls
TO sa_app;
-- Support tickets. The tickets are the admin app's tables; the Super Admin reads and answers them. See docs/support-tickets-contract.md.
-- Nobody deletes a ticket (it has deleted_at), so no user gets DELETE on these four tables.
GRANT SELECT, INSERT, UPDATE ON support_tickets, support_ticket_comments, support_ticket_attachments, support_ticket_events TO sa_app;
-- sa_support_tickets is the Super Admin's own overlay (remarks and the like). The tenant app's database user must have NO right on it:
--   REVOKE ALL ON sa_support_tickets FROM <tenant app user>;
-- The tenant app's database user needs on the four admin tables (and no DELETE):
--   GRANT SELECT, INSERT, UPDATE ON support_tickets, support_ticket_comments, support_ticket_attachments, support_ticket_events TO <tenant app user>;
--   REVOKE DELETE ON support_tickets, support_ticket_comments, support_ticket_attachments, support_ticket_events FROM <tenant app user>;
-- Run these again for sa_app after migration t3a9c1e5b742 if the grants were made before it (the tables keep their rights; new columns follow).
-- The tenant app reads sa_tenant_agent_config to apply the agent limits (maximum agents, maximum versions per agent). Its own database user needs: GRANT SELECT ON sa_tenant_agent_config TO <tenant app user>;
-- The tenant app reads sa_tenant_access_caps to apply the View caps below the module level (sub-pages, tabs, actions). Its own database user needs: GRANT SELECT ON sa_tenant_access_caps TO <tenant app user>;
-- The tenant app reads sa_tenant_data_retention to know how many days to keep a company's data (no row means 90). Its own database user needs: GRANT SELECT ON sa_tenant_data_retention TO <tenant app user>;
-- The tenant app reads sa_tenant_concurrent_calls to hold a tenant's calls to its limit on each carrier (no row means 0). Its own database user needs: GRANT SELECT ON sa_tenant_concurrent_calls TO <tenant app user>;
-- The tenant app reads sa_kb_details to apply the Knowledge Base limits to uploads. Its own database user needs: GRANT SELECT ON sa_kb_details TO <tenant app user>;

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 3. The audit log: add and read only. No UPDATE, no DELETE, no TRUNCATE, no ALTER, no ownership.
--    Triggers on the table refuse UPDATE, DELETE and TRUNCATE for everyone as well (migration p8b3d5f7a621).
-- ---------------------------------------------------------------------------------------------------------------------------------
GRANT SELECT, INSERT ON sa_audit_log TO sa_app;
GRANT SELECT, UPDATE ON sa_profile TO sa_app;                       -- the Super Admin's profile: read, and Edit Details updates it

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 4. SaaS tables the application reads or changes. The least it needs, found by scanning the code.
-- ---------------------------------------------------------------------------------------------------------------------------------
GRANT SELECT ON pages, sub_pages, tenants, users TO sa_app;
GRANT SELECT ON auth_identities TO sa_app;                          -- password reset: is the tenant admin linked to Firebase? (the SELECT only; nothing is written)
GRANT UPDATE (status, updated_at) ON tenants TO sa_app;             -- switch a tenant on or off
GRANT UPDATE (password_hash, updated_at) ON users TO sa_app;        -- generate or reset a tenant admin's password
GRANT SELECT, INSERT, DELETE ON user_page_access TO sa_app;         -- Enable Modules
GRANT UPDATE (level) ON user_page_access TO sa_app;                 -- Enable Modules: ON CONFLICT DO UPDATE of the tenant admin's rows

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 5. The rule for later: every NEW table the application starts to use needs ONE more GRANT line here and on every server.
--    A missing grant shows as "permission denied for table X" on the screen that needs it. Add the line below the section it belongs to.
--    A new table of the application (sa_ prefix): GRANT SELECT, INSERT, UPDATE, DELETE ON new_table TO sa_app;
--    A new SaaS table the app only reads:           GRANT SELECT ON new_table TO sa_app;
--    Migration p8b3d5f7a621 (audit log) adds no table and needs no new grant.
-- ---------------------------------------------------------------------------------------------------------------------------------

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 6. Checks. Run as the OWNER after the grants.
-- ---------------------------------------------------------------------------------------------------------------------------------
-- The app user is not a superuser and cannot create roles or databases (all three columns must be false):
--   SELECT rolname, rolsuper, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = 'sa_app';
-- The app user can add and read the audit log but not change it (can_delete_audit and can_update_audit must be false):
--   SELECT has_table_privilege('sa_app', 'sa_audit_log', 'INSERT') AS can_add,
--          has_table_privilege('sa_app', 'sa_audit_log', 'SELECT') AS can_read,
--          has_table_privilege('sa_app', 'sa_audit_log', 'DELETE') AS can_delete_audit,
--          has_table_privilege('sa_app', 'sa_audit_log', 'UPDATE') AS can_update_audit,
--          has_table_privilege('sa_app', 'sa_audit_log', 'TRUNCATE') AS can_truncate_audit;
-- The app user cannot create tables (must be false; on PostgreSQL 14 and older the public schema may allow it, then run
-- REVOKE CREATE ON SCHEMA public FROM PUBLIC after checking that no other application depends on it):
--   SELECT has_schema_privilege('sa_app', 'public', 'CREATE') AS can_create_tables;
-- The chain of the audit log is unbroken (ok must be true). Also available on the Audit Logs screen, button Verify:
--   SELECT * FROM sa_audit_verify();

-- ---------------------------------------------------------------------------------------------------------------------------------
-- 7. Development only: clearing test rows from the audit log.
--    The table refuses DELETE and TRUNCATE. The OWNER can switch the triggers off for one statement. Never do this on a real server:
--    it breaks the chain of fingerprints, and Verify will report it.
-- ---------------------------------------------------------------------------------------------------------------------------------
--   ALTER TABLE sa_audit_log DISABLE TRIGGER USER;
--   TRUNCATE sa_audit_log;
--   ALTER TABLE sa_audit_log ENABLE TRIGGER USER;
