# migrations

Plain SQL migration files, shared by every language and run by [dbmate](https://github.com/amacneil/dbmate). Each file has a `-- migrate:up` and a `-- migrate:down` section and is named `<UTC timestamp>_<module>_<what>.sql`.

Each module keeps its tables in its own Postgres schema, named after the module (`issue_tracker`).

| File                                      | What it does                                                               |
| ----------------------------------------- | -------------------------------------------------------------------------- |
| `20261129000001_issue_tracker_schema.sql` | Issue tracker tables, the `issue_tracker_app` role, and row-level security |

Migrations carry schema and reference data only. Development users and other fixtures live with the module that needs them (`tenants/issue-tracker/deploy/dev-seed/`).
