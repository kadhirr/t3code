import type { ScopedThreadRef } from "@t3tools/contracts";
import { ChevronLeftIcon, ChevronRightIcon, ListChecksIcon } from "lucide-react";
import { useGT } from "gt-react";
import { useState } from "react";

import { listAgentPlans, type AgentPlanRevision } from "../../session-logic";
import { useQuietThreadProjection } from "../../state/entities";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { usePublishedPlanMarkdown } from "./usePublishedPlanMarkdown";

/** The thread's latest agent plan, with every earlier revision one step back. */
export function AgentPlanPane({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const gt = useGT();
  const projection = useQuietThreadProjection(threadRef)?.projection ?? null;
  const revisions = listAgentPlans(projection);
  // Null follows the newest revision, so a revised plan replaces the one on screen.
  const [selectedId, setSelectedId] = useState<AgentPlanRevision["id"] | null>(null);

  if (revisions.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <ListChecksIcon aria-hidden className="size-5 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">{gt`No plan yet. It appears here when the agent finishes one.`}</p>
      </div>
    );
  }

  const latestIndex = revisions.length - 1;
  const selectedIndex =
    selectedId === null
      ? latestIndex
      : revisions.findIndex((revision) => revision.id === selectedId);
  const index = selectedIndex === -1 ? latestIndex : selectedIndex;
  const revision = revisions[index]!;
  const select = (next: number) =>
    setSelectedId(next >= latestIndex ? null : (revisions[next]?.id ?? null));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b px-3 py-2 text-xs">
        <span className="min-w-0 flex-1 truncate text-muted-foreground">
          {index === latestIndex
            ? gt`Latest plan, revision ${{ revision: index + 1 }} of ${{ total: revisions.length }}`
            : gt`Revision ${{ revision: index + 1 }} of ${{ total: revisions.length }}`}
          {" · "}
          {revision.source === "tool" ? gt`Published by the agent` : gt`From plan mode`}
        </span>
        {revisions.length > 1 ? (
          <>
            <Button
              variant="ghost-muted"
              size="icon-xs"
              aria-label={gt`Earlier revision`}
              disabled={index === 0}
              onClick={() => select(index - 1)}
            >
              <ChevronLeftIcon aria-hidden />
            </Button>
            <Button
              variant="ghost-muted"
              size="icon-xs"
              aria-label={gt`Later revision`}
              disabled={index === latestIndex}
              onClick={() => select(index + 1)}
            >
              <ChevronRightIcon aria-hidden />
            </Button>
          </>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        <AgentPlanRevisionBody key={revision.id} revision={revision} threadRef={threadRef} />
      </div>
    </div>
  );
}

function AgentPlanRevisionBody({
  revision,
  threadRef,
}: {
  readonly revision: AgentPlanRevision;
  readonly threadRef: ScopedThreadRef;
}) {
  const gt = useGT();
  const published = usePublishedPlanMarkdown(
    threadRef.environmentId,
    revision.source === "tool" ? revision.attachmentId : null,
  );
  const markdown =
    revision.source === "plan-mode"
      ? revision.markdown
      : published.status === "ready"
        ? published.markdown
        : null;
  if (markdown === null) {
    return published.status === "failed" ? (
      <p className="text-sm text-muted-foreground">{gt`This plan could not be loaded.`}</p>
    ) : (
      <Spinner className="size-4" />
    );
  }
  return (
    <ChatMarkdown
      text={markdown}
      cwd={undefined}
      environmentId={threadRef.environmentId}
      threadRef={threadRef}
      isStreaming={false}
      headingLevelOffset={1}
    />
  );
}
