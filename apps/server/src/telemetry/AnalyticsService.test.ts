import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import * as AnalyticsService from "./AnalyticsService.ts";

it.effect("drops every event, so nothing is queued to send", () =>
  Effect.gen(function* () {
    const analytics = yield* AnalyticsService.AnalyticsService;
    assert.isFalse(yield* analytics.record("server.boot.heartbeat", { threadCount: 1 }));
    assert.isFalse(yield* analytics.record("agent.feedback", {}, { anonymous: true }));
  }).pipe(Effect.provide(AnalyticsService.layer)),
);
