# Product analytics

This fork sends no telemetry. Upstream T3 Code sends product usage events to `ingest.t3.codes`
(PostHog), relay connection traces to Axiom, and mobile crash reports through `expo-observe`.
This fork cuts each one at its source and keeps the call sites, so upstream merges stay small:

- [`AnalyticsService`](../../apps/server/src/telemetry/AnalyticsService.ts) is a no-op layer.
  `record` returns `false`, so callers such as agent feedback keep their reports local and unsent.
- The shared relay tracer's [`layer`](../../packages/shared/src/relayTracing.ts) never builds an
  OTLP exporter. Relay spans stay on the local tracer. Builds read no tracing URL, dataset or token.
- The mobile app has no `expo-observe` and no crash report setting.

User-configured OTLP export and the local trace file are not telemetry and still work.

## The build check

[`scripts/check-outside-endpoints.ts`](../../scripts/check-outside-endpoints.ts) runs before
`build` and `build:desktop` and in CI. It fails on telemetry hosts, keys and SDKs, and on any
outside host in shipped source that is not in
[`scripts/outside-endpoints.json`](../../scripts/outside-endpoints.json). Telemetry fails even
when its host is allowlisted.

When an upstream merge fails the check, find what the new host does. Add it with a reason only if
it serves a feature the user turns on. If it reports usage, errors or traces, cut it at the source
as above.
