import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import { ThreadId } from "@t3tools/contracts";
import { PUBLISH_PLAN_MAX_BYTES } from "@t3tools/shared/toolOutput";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import { resolveAttachmentPathById } from "../attachmentStore.ts";
import * as ServerConfig from "../config.ts";
import * as PublishedPlans from "./PublishedPlans.ts";

const layerTest = PublishedPlans.layer.pipe(
  Layer.provideMerge(ServerConfig.layerTest(process.cwd(), { prefix: "t3-published-plans-" })),
  Layer.provideMerge(NodeServices.layer),
);

describe("PublishedPlans", () => {
  it.effect("keeps a plan of up to 200 KB as a markdown thread attachment", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const config = yield* ServerConfig.ServerConfig;
      const plans = yield* PublishedPlans.PublishedPlans;
      const threadId = ThreadId.make("thread-published-plan");
      const markdown = `# Plan\n${"x".repeat(PUBLISH_PLAN_MAX_BYTES - 7)}`;

      const { attachmentId } = yield* plans.publish({ threadId, markdown });
      const stored = resolveAttachmentPathById({
        attachmentsDir: config.attachmentsDir,
        attachmentId,
      });
      expect(stored?.endsWith(".md")).toBe(true);
      expect(yield* fileSystem.readFileString(stored ?? "")).toBe(markdown);

      const tooLarge = yield* plans
        .publish({ threadId, markdown: `${markdown}界` })
        .pipe(Effect.flip);
      expect(tooLarge._tag).toBe("PublishedPlanTooLargeError");
    }).pipe(Effect.provide(layerTest)),
  );
});
