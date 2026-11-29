---
spec-impact: none
---

Tenant tier, issue-tracker; inside the telemetry stand-in for the TypeScript template (ADR-0004), no extension point needed. Logs are now emitted through the OpenTelemetry logs SDK as well as stdout and exported over OTLP with the traces and metrics, so they reach Loki carrying the trace and span ids of the request. No requirement changes.
