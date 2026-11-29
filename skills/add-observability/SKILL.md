---
name: add-observability
description: Instrument a module with OpenTelemetry traces, metrics and logs, and add a Grafana dashboard and an alert for it. Use when a module is new or has no telemetry, and as the follow-up to an incident that the existing telemetry did not explain.
metadata:
  tiers: core, pack, tenant
  priority: P0
---

# Add observability

All three signals go through the OpenTelemetry SDK, in every backend language. Nothing is instrumented against a vendor's API.

## Steps

1. Run `place-change`. Instrumentation lives in the module that owns the code it observes; a tenant never instruments a pack or Core module by editing it.
2. Write down what an operator must be able to answer about this module: is it up, is it slow, is it failing, and for whom. For an incident follow-up, add the question nobody could answer during the incident. Each question becomes a signal in step 4.
3. Set up the SDK once per service. The Core telemetry kit for each language is not built, and the layout has no Core module for it yet. Until it exists, call the language's OpenTelemetry SDK (TypeScript, Python, Java, Go) from a stand-in under the tenant's `internal/`, list it in the tenant's `AGENTS.md` as a stand-in, and record it with `write-adr`. The stand-in:
   - sets the service name and the deployed version as resource attributes;
   - exports traces, metrics and logs over OTLP to the endpoint in `OTEL_EXPORTER_OTLP_ENDPOINT`, which the deploy profile sets. No endpoint or credential is written in code.
4. Add the signals:
   - **Traces:** one span per inbound request, per background job run and per outbound call, with the error recorded on failure. Trace context carries through the outbox and the job queue, so a job joins the trace of the request that caused it.
   - **Metrics:** a request counter, an error counter and a duration histogram per operation, plus one metric per question from step 2 that those do not answer. Attribute values come from a fixed set: route template, status, job name. Never a user ID or a raw URL.
   - **Logs:** emit through the OpenTelemetry logs SDK, or a bridge from the language's logger, so each record carries its trace and span IDs. Writing to stdout alone is not enough.
5. This is behavior, so add a requirement with `write-spec` naming the persona who operates the system (`write-persona` if none exists), for example "An operator can follow one request from the API through its background job".
6. Add a golden test under the module's `tests/golden/`, tagged `[ID]`. It runs the operation against the SDK's in-memory exporters and asserts the span, the metric and the log record exist, and that the log record carries the span's trace ID. Set the requirement to `active` in the same change.
7. Add the dashboard: one Grafana dashboard for the module, kept as a JSON file in the module. It shows request rate, error rate and duration per operation, and links to traces in Tempo and logs in Loki. Follow an existing dashboard's directory if the repository has one; otherwise name the directory you chose in the module's `AGENTS.md`.
8. Add the alert: at least one Grafana alert rule, kept as a file beside the dashboard, on a symptom a user would notice (error rate or duration), with a threshold and a duration. When the module has a performance requirement, use its budget as the threshold and put the requirement ID in the rule's name (`add-performance-budget`).
9. The design names Tempo for traces and Loki for logs, and no store for metrics. If the dashboard or the alert needs one that is not deployed, ask a person, then record the answer with `write-adr`.
10. No shared Grafana, Loki and Tempo profile exists yet, so the dashboard and the alert cannot be loaded from this repository alone. The golden test in step 6 is the proof today. Say in your report that the dashboard and the alert were written but not loaded, unless you loaded them into a running stack and saw data.
11. Write the change file with `skills/write-spec/scripts/new-change.ts` (`--impact adds`).
12. Run `update-context`: the module's `AGENTS.md` lists the signals it emits, the dashboard and alert files, and any stand-in.
13. Finish with `run-checks`.

## Next

`add-performance-budget`, to turn a duration metric into a budget that is tested and alerted on. `deploy`, to set the OTLP endpoint for a target.

## Never

- Send a signal around OpenTelemetry: no vendor agent, no logs to stdout only, no hand-rolled metrics endpoint.
- Put a secret, a token, a password or personal data in a span attribute, a metric attribute or a log record.
- Use an unbounded value (user ID, record ID, raw URL) as a metric attribute.
- Add an alert nobody can act on, or one with no threshold and duration.
- Report a dashboard or an alert as working when it was never loaded into Grafana.
