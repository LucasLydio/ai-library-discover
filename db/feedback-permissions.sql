-- Run as migration administrator, never as the read-only catalog login.
GRANT SELECT,INSERT,DELETE ON reader_searches TO library_web_auth;
GRANT SELECT,INSERT ON recommendation_feedback TO library_web_auth;
GRANT UPDATE(verdict,updated_at) ON recommendation_feedback TO library_web_auth;
