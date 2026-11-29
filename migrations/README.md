# migrations

Plain SQL migration files for Core and the shared packs, run by [dbmate](https://github.com/amacneil/dbmate). Each file has a `-- migrate:up` and a `-- migrate:down` section and is named `<UTC timestamp>_<module>_<what>.sql`. The first is `core/auth`'s.

An app keeps its own stream in its own repository's `migrations/` directory, in the same format (ADR-0005). Its deploy runs the Core and pack migrations it depends on, then its own.

Each module keeps its tables in its own Postgres schema, named after the module (`issue_tracker`).

Migrations carry schema and reference data only. Development users and other fixtures live with the app that needs them (the issue tracker keeps its in `deploy/dev-seed/`).
