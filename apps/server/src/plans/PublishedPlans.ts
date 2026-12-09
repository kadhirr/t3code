import type { ThreadId } from "@t3tools/contracts";
import { PUBLISH_PLAN_MAX_BYTES } from "@t3tools/shared/toolOutput";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { resolveAttachmentRelativePath } from "../attachmentPaths.ts";
import { createAttachmentId } from "../attachmentStore.ts";
import * as ServerConfig from "../config.ts";

export class PublishedPlanTooLargeError extends Schema.TaggedError<PublishedPlanTooLargeError>()(
  "PublishedPlanTooLargeError",
  { bytes: Schema.Number },
) {
  override get message(): string {
    return `The plan is ${this.bytes} bytes; the limit is ${PUBLISH_PLAN_MAX_BYTES}.`;
  }
}

export class PublishedPlanStoreError extends Schema.TaggedError<PublishedPlanStoreError>()(
  "PublishedPlanStoreError",
  { cause: Schema.Defect() },
) {
  override get message(): string {
    return "Could not save the plan.";
  }
}

/** Keeps each published plan as a thread attachment, so its size never reaches the thread wire. */
export class PublishedPlans extends Context.Service<
  PublishedPlans,
  {
    readonly publish: (input: {
      readonly threadId: ThreadId;
      readonly markdown: string;
    }) => Effect.Effect<
      { readonly attachmentId: string },
      PublishedPlanTooLargeError | PublishedPlanStoreError
    >;
  }
>()("t3/plans/PublishedPlans") {}

const encoder = new TextEncoder();

const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const config = yield* ServerConfig.ServerConfig;

  const publish: PublishedPlans["Service"]["publish"] = Effect.fn("PublishedPlans.publish")(
    function* (input) {
      const bytes = encoder.encode(input.markdown).byteLength;
      if (bytes > PUBLISH_PLAN_MAX_BYTES) return yield* new PublishedPlanTooLargeError({ bytes });
      // The thread prefix lets thread deletion and rollback find the file.
      const attachmentId = createAttachmentId(input.threadId, "md");
      const filePath =
        attachmentId === null
          ? null
          : resolveAttachmentRelativePath({
              attachmentsDir: config.attachmentsDir,
              relativePath: `${attachmentId}.md`,
            });
      if (attachmentId === null || filePath === null) {
        return yield* new PublishedPlanStoreError({ cause: new Error("Invalid thread id.") });
      }
      yield* fileSystem.writeFileString(filePath, input.markdown).pipe(
        Effect.mapError((cause) => new PublishedPlanStoreError({ cause })),
        // A partly written plan must not stay behind a reference.
        Effect.onError(() => fileSystem.remove(filePath, { force: true }).pipe(Effect.ignore)),
        Effect.uninterruptible,
      );
      return { attachmentId };
    },
  );

  return PublishedPlans.of({ publish });
});

export const layer = Layer.effect(PublishedPlans, make);
