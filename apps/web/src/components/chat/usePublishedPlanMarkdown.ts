import type { EnvironmentId } from "@t3tools/contracts";
import { useEffect, useState } from "react";

import { useAssetUrlState } from "../../assets/assetUrls";

export type PublishedPlanMarkdown =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly markdown: string }
  | { readonly status: "failed" };

// A published revision never changes, so its text is kept once loaded.
const loadedPlans = new Map<string, string>();
const LOADED_PLANS_LIMIT = 50;

function remember(attachmentId: string, markdown: string) {
  loadedPlans.delete(attachmentId);
  loadedPlans.set(attachmentId, markdown);
  if (loadedPlans.size > LOADED_PLANS_LIMIT) {
    const oldest = loadedPlans.keys().next().value;
    if (oldest !== undefined) loadedPlans.delete(oldest);
  }
}

/** The text of a plan an agent published with `t3_publish_plan`, read from its attachment. */
export function usePublishedPlanMarkdown(
  environmentId: EnvironmentId,
  attachmentId: string | null,
): PublishedPlanMarkdown {
  const cached = attachmentId === null ? undefined : loadedPlans.get(attachmentId);
  const assetUrl = useAssetUrlState(
    attachmentId === null || cached !== undefined ? null : environmentId,
    attachmentId === null || cached !== undefined
      ? null
      : {
          _tag: "attachment",
          attachmentId,
          fileName: "plan.md",
          mimeType: "text/markdown",
          disposition: "inline",
        },
  );
  const url = assetUrl._tag === "Success" ? assetUrl.url : null;
  const [loaded, setLoaded] = useState<{
    readonly attachmentId: string;
    readonly result: PublishedPlanMarkdown;
  } | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches the plan attachment from its asset URL and aborts the request on cleanup
  useEffect(() => {
    if (attachmentId === null || url === null) return;
    const controller = new AbortController();
    void fetch(url, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Plan request failed with ${response.status}.`);
        const markdown = await response.text();
        remember(attachmentId, markdown);
        if (!controller.signal.aborted) {
          setLoaded({ attachmentId, result: { status: "ready", markdown } });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoaded({ attachmentId, result: { status: "failed" } });
        }
      });
    return () => controller.abort();
  }, [attachmentId, url]);

  if (attachmentId === null) return { status: "failed" };
  if (cached !== undefined) return { status: "ready", markdown: cached };
  if (loaded?.attachmentId === attachmentId) return loaded.result;
  return assetUrl._tag === "Failure" ? { status: "failed" } : { status: "loading" };
}
