import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

/** Loads once per key. Old data stays visible while it is refreshed, so the page never flickers. */
export function useOpsData<T>(loader: () => Promise<T>, key: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useRef(loader);
  load.current = loader;
  const run = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++run.current;
    try {
      const next = await load.current();
      if (mine === run.current) { setData(next); setFailed(false); }
    } catch {
      if (mine === run.current) setFailed(true);
    }
  }, []);
  useEffect(() => {
    void reload();
    return () => { run.current += 1; };
  }, [reload, key]);
  return { data, setData, failed, reload };
}

export function errorText(error: unknown, fallback: string): string {
  const e = error as { response?: { data?: { error?: string } } };
  return e?.response?.data?.error || fallback;
}

/** Opens a page of the workspace and keeps the address parameters the browser extension needs. */
export function useOpsNavigate() {
  const navigate = useNavigate();
  const { search } = useLocation();
  return useCallback((path: string, extra: Record<string, string> = {}) => {
    const params = new URLSearchParams(search);
    for (const key of ["aufgabe", "kennzahl", "monat"]) params.delete(key);
    for (const [key, value] of Object.entries(extra)) params.set(key, value);
    const query = params.toString();
    navigate(`/odin-go/${path}${query ? `?${query}` : ""}`);
  }, [navigate, search]);
}
