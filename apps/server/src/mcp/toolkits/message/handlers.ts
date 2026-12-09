import { OrchestratorMcpFailure } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as PublishedPlans from "../../../plans/PublishedPlans.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { MessageToolkit } from "./tools.ts";

const handlers = {
  send_to_user: McpToolAccess.actsAsCaller((input) =>
    Effect.succeed({
      sentMessage: input.message,
      message: "Shown to the user. Don't repeat it.",
    }),
  ),
  t3_publish_plan: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const scope = yield* McpInvocationContext.McpInvocationContext;
      const { thread } = yield* McpInvocationContext.requireThreadScope(scope, "t3_publish_plan");
      const { attachmentId } = yield* PublishedPlans.PublishedPlans.pipe(
        Effect.flatMap((plans) =>
          plans.publish({ threadId: thread.threadId, markdown: input.markdown }),
        ),
        Effect.mapError((error) =>
          error._tag === "PublishedPlanTooLargeError"
            ? new OrchestratorMcpFailure({ code: "invalid_request", message: error.message })
            : new OrchestratorMcpFailure({ code: "orchestration_error", message: error.message }),
        ),
      );
      return {
        planAttachmentId: attachmentId,
        message: "Published as your current plan. Publish again when it changes.",
      };
    }),
  ),
} satisfies McpToolAccess.Handlers<typeof MessageToolkit.tools>;

export const layer = McpToolAccess.toLayer(MessageToolkit, handlers);
