import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { ChevronRightIcon, ListChecksIcon } from "lucide-react";
import { useGT } from "gt-react";

import { cn } from "../../lib/utils";
import { useRightPanelStore } from "../../rightPanelStore";
import { listAgentPlans } from "../../session-logic";
import { useQuietThreadProjection } from "../../state/entities";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import {
  THREAD_DETAILS_PANEL_CHEVRON_CLASS,
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
} from "./threadDetailsPanelStyles";

/** Opens the agent's latest plan in the side pane; shown once the thread has a plan. */
export function ThreadDetailsAgentPlan(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
}) {
  const gt = useGT();
  const ref = scopeThreadRef(props.environmentId, props.threadId);
  const revisions = listAgentPlans(useQuietThreadProjection(ref)?.projection ?? null);
  if (revisions.length === 0) return null;
  return (
    <ThreadDetailsSection headingId="thread-details-agent-plan-heading" title={gt`Plan`}>
      <div>
        <ThreadDetailsControl
          panel
          aria-label={gt`Open the agent plan`}
          onClick={() => useRightPanelStore.getState().open(ref, "agent-plan")}
        >
          <ListChecksIcon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />
          <span className={cn(THREAD_DETAILS_PANEL_LABEL_CLASS, "min-w-0 flex-1 truncate")}>
            {gt`Agent plan`}
          </span>
          <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
            {revisions.length}
          </span>
          <ChevronRightIcon aria-hidden className={THREAD_DETAILS_PANEL_CHEVRON_CLASS} />
        </ThreadDetailsControl>
      </div>
    </ThreadDetailsSection>
  );
}
