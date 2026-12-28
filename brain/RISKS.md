# Risks

| ID | Risk | What to do |
|---|---|---|
| R-001 | The school's rules may still change | Record the approved version under School decisions before real use |
| R-002 | Responsibility for stored devices is a school decision | Record it before the first device is stored. The slip says "not decided" until then |
| R-003 | A medical watch in storage can't warn the learner | The Principal decides each case and records an exception, without the reason |
| R-004 | The system holds children's names and parents' phone numbers | HTTPS, own accounts, backups kept safe, erase leavers. |
| R-005 | Someone can lock a colleague out for 15 minutes by typing five wrong passwords for them | Accepted for now: the Digital Manager can see it is happening and wait it out |
| R-006 | No second sign-in step yet for the Digital Manager and the Principal | T-005 |
| R-007 | The activity log refuses change through the app and through ordinary database commands, but whoever owns the database can remove that guard | Keep backups where that person can't change them |
| R-008 | If the internet or power fails, the desk stops | Keep the printed register and a paper sheet at the desk |
| R-009 | "School days" for a review are counted as weekdays, because the system doesn't know the school's holidays | The reviewer sees a late mark and decides |
| R-010 | Staff may write private details in free-text boxes | The forms say what to leave out; train staff |
| R-011 | The repo is public, so anyone can read how the rules work | No secret, name or school document goes in. Protection comes from sign-in and permissions, not from hidden code |
| R-012 | PostgreSQL 10 has had no security fixes since November 2022, and the hosting offers nothing newer | Only the API reaches it, with a login that has few rights. Move to a newer server when there is one |
| R-013 | If the hosting or the API is down, the site can't work | Same paper fallback as R-008 |
