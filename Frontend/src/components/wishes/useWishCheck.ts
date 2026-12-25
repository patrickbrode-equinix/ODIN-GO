import { useEffect, useState } from "react";
import { api } from "../../api/api";
import { toPayload, type WishConflict, type WishValues } from "./wishModel";

/** Checks unsaved wishes for contradictions on the server (same rules as when saving), shortly after the last change. */
export function useWishCheck(values: WishValues, enabled: boolean, userId?: number) {
  const [result, setResult] = useState<{ conflicts: WishConflict[]; error: string | null } | null>(null);
  useEffect(() => {
    if (!enabled) { setResult(null); return; }
    let current = true;
    const timer = window.setTimeout(() => {
      api.post("/shift-config/employee-preferences/check", { userId, preferences: toPayload(values) })
        .then((response) => { if (current) setResult({ conflicts: response.data?.conflicts || [], error: response.data?.error || null }); })
        .catch(() => { if (current) setResult(null); });
    }, 400);
    return () => { current = false; window.clearTimeout(timer); };
  }, [values, enabled, userId]);
  return result;
}
