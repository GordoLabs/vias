---
name: deploy
description: Ship a system to a host with a Docker Compose profile for the target (laptop, VM, on-prem or any cloud), secrets encrypted with SOPS, and a health check on every service. Use when a system is deployed to a new target, when its services or secrets change, and for each release to a host.
metadata:
  tiers: app
  priority: P0
---

# Deploy

The same images run on every target. Only the Compose profile and the encrypted secrets differ.

## Steps

1. Run `place-change`. A deploy profile belongs to the system being shipped, so it lives in the app's repository, under `deploy/`. The shared Core profile, the service templates and the one deploy CLI are not built yet, so write the files below by hand and list them in the app's `AGENTS.md`.
2. Name the target: laptop, VM, on-prem or a named cloud host. Reuse the app's Compose file if it has one and add a profile; do not start a second file.
3. Give every service a health endpoint, built in the language's HTTP framework (Hono, FastAPI, Spring Boot, net/http + chi). It answers without a model call and fails when the service cannot reach Postgres. This is behavior, so:
   - add a requirement with `write-spec`, naming the persona who operates the system (`write-persona` if none exists);
   - add a golden test under the app's `tests/golden/`, tagged `[ID]`, that the endpoint reports healthy when the service is up and unhealthy when the database is down.
4. Build one Docker image per service. Pin every base image and every Compose `image:` to a version tag or digest.
5. Write the Compose file with one profile per target (`profiles:` on each service):
   - every service, Postgres included, has a `healthcheck:`, and dependents wait with `depends_on: condition: service_healthy`;
   - on the laptop profile every published port binds to localhost, as `127.0.0.1:<host>:<container>`;
   - migrations are plain SQL files run by dbmate as a one-shot service before the application starts: the Core and pack migrations the system depends on, then the system's own `migrations/`;
   - a setting that is not secret is a plain environment value. A secret is a variable name only, with no value in the file.
6. Keep secrets in a SOPS-encrypted file per target, next to the Compose file. Encrypt with a key that needs no cloud KMS, and keep the private key out of the repository. Check the file is encrypted before it is staged: every value starts with `ENC[`. Supply the values at start time:

   ```bash
   sops exec-env <secrets-file> 'docker compose --profile <target> up -d --wait'
   ```

7. Validate without starting anything: `docker compose --profile <target> config --quiet`.
8. Bring it up on a laptop first with the command in step 6 and the laptop profile. `--wait` returns only when every health check passes. Confirm with `docker compose --profile laptop ps`, then stop it with `docker compose --profile laptop down`.
9. For any host that is not the laptop you are working on: stop and ask the user for a go-ahead that names that host. State the profile, the image tags and the migrations that will run. Deploy only after a yes for that host, then confirm every service is healthy and report the image tags that are running.
10. Record what is not the design default (a host-specific service, a different orchestrator, a secret store other than SOPS) with `write-adr`.
11. Write the change file with `skills/write-spec/scripts/new-change.ts`, listing the health requirement under `--impact adds`, or `--impact none` when only the profile changed.
12. Release the app's CLI with the same version as the services it calls. It is not deployed to a host: the release workflow (`agent-release.yml`, see `add-agent-surface`) attaches it to the app's GitHub release for Linux, macOS and Windows, and people install it from there. Tell users the address to sign in to (`<program> login --url <address>`).
13. Run `update-context`: the app's `AGENTS.md` names the Compose file, the profiles, the secrets files and the command that deploys each target.
14. Finish with `run-checks`.

## Next

`add-observability`, so the deployed services export telemetry, and `add-performance-budget`, so their budgets become alerts.

## Never

- Write a plaintext secret into a Compose file, a Dockerfile, a migration, an image layer or any file in the repository, or print one in a log or a reply.
- Use `:latest`, or an image with no tag.
- Ship a service with no health check, or one that reports healthy without checking its dependencies.
- Bind a laptop port to `0.0.0.0`.
- Deploy to a host, or run a migration against its database, without the user's go-ahead for that host.
- Require a cloud-only managed service. The same profile must run on one VM.
