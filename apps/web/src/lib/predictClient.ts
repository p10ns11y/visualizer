import {
  predictBoardAnswers,
  type BoardPredictionPlan,
  type ExternalPredictionHint,
  type Snapshot,
} from "@p10ns11y/sdk";
import { useEffect, useMemo, useState } from "react";

type PredictResponse = {
  ok?: boolean;
  hints?: Partial<Record<string, ExternalPredictionHint>>;
  activeAgent?: string | null;
};

const hintCache = new Map<string, Partial<Record<string, ExternalPredictionHint>>>();

function cacheKeyOf(state: Snapshot): string {
  return JSON.stringify({
    text: state.text,
    type: state.type ?? "",
    answers: state.answers,
    decisions: state.decisions.map((d) => [d.card, d.choice]),
    suggestions: state.suggestions,
  });
}

/**
 * Non-blocking predictions hook:
 * - Layer 1 (0 ms, synchronous): deterministic SDK inference so questions render prefilled immediately.
 * - Layer 2 (async, background): queries /runner/predict (decision model / ACP SI) and merges any
 *   stronger hints without shifting layout or blocking user overrides.
 */
export function useBoardPredictions(state: Snapshot): BoardPredictionPlan {
  const key = cacheKeyOf(state);
  const [hints, setHints] = useState<Partial<Record<string, ExternalPredictionHint>> | undefined>(() =>
    hintCache.get(key),
  );

  useEffect(() => {
    const cached = hintCache.get(key);
    if (cached) {
      setHints(cached);
      return;
    }
    if (!state.text.trim() && !state.type) return;
    const ac = new AbortController();
    void fetch("/runner/predict", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text: state.text,
        type: state.type,
        answers: state.answers,
        decisions: state.decisions,
        suggestions: state.suggestions,
      }),
      signal: ac.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const body = (await res.json()) as PredictResponse;
        if (ac.signal.aborted || !body.ok || !body.hints) return;
        if (hintCache.size > 64) hintCache.clear();
        hintCache.set(key, body.hints);
        setHints(body.hints);
      })
      .catch(() => {
        // Runner offline or aborted: Layer 1 predictions remain active at 0 ms.
      });
    return () => ac.abort();
  }, [key, state.text, state.type, state.answers, state.decisions, state.suggestions]);

  return useMemo(() => predictBoardAnswers(state, hints), [state, hints]);
}

export function resetPredictionCache(): void {
  hintCache.clear();
}
