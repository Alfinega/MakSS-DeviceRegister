-- What the app's own login may do on the live database. Run once by the login that owns the tables, after 000 and 001:
--   psql -v app=THE_APP_LOGIN -f db/live/app-rights.sql
-- It can't make, change or drop a table, and it can't rewrite the activity log, the storage record or a case's notes.
revoke create on schema public from public;
revoke all on all tables in schema public from public;
grant usage on schema public to :"app";
grant select on all tables in schema public to :"app";
revoke all on schema_step from :"app";
grant insert on audit_log, movement, incident_note, class_permission, device, held_item, incident, learner, login_attempt, place, setting, tag_counter, term, use_request, use_request_device to :"app";
grant update on device, held_item, incident, incident_note, learner, place, setting, tag_counter, term, use_request to :"app";
grant delete on class_permission, login_attempt, setting to :"app";
grant insert, update on "user", account, session, verification to :"app";
grant delete on session, verification to :"app";
