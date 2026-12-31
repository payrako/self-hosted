-- The application role must never own the schema or write migration digests.
BEGIN;
SELECT 'CREATE ROLE payrako_runtime LOGIN'
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='payrako_runtime') \gexec
ALTER ROLE payrako_runtime NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'password';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO payrako_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO payrako_runtime;
REVOKE ALL ON migrations FROM payrako_runtime;
GRANT SELECT ON migrations TO payrako_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO payrako_runtime;
COMMIT;
