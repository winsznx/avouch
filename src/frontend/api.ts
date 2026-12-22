import { invoke } from "@forge/bridge";
import { useCallback, useEffect, useState } from "react";
import type { ApiName, ApiReq, ApiRes } from "../shared/api";
import { copy } from "./content/copy";

interface Envelope<T> {
  body: T;
  metadata?: unknown;
}

function isEnvelope<T>(value: T | Envelope<T>): value is Envelope<T> {
  return typeof value === "object" && value !== null && "body" in value && "metadata" in value;
}

export async function call<K extends ApiName>(name: K, req: ApiReq<K>): Promise<ApiRes<K>> {
  const payload: Record<string, unknown> = { ...req };
  const response = await invoke<Record<string, unknown>, ApiRes<K>>(name, payload);
  return isEnvelope(response) ? response.body : response;
}

const INVOKE_PREFIX = /^there was an error invoking the function\s*-\s*/i;
const TECHNICAL = /[{}<>[\]]|\n|error:|undefined|null|status code|exception|stack|\bat\s+\S+\s+\(/i;

export function errorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const cleaned = raw.replace(INVOKE_PREFIX, "").trim();
  if (cleaned.length > 0 && cleaned.length <= 200 && !TECHNICAL.test(cleaned) && /[.?!]$/.test(cleaned)) {
    return cleaned;
  }
  return copy.common.error;
}

export type Loaded<T> =
  | { state: "loading"; data: null; error: null; reload: () => void; setData: (data: T) => void }
  | { state: "error"; data: null; error: string; reload: () => void; setData: (data: T) => void }
  | { state: "ready"; data: T; error: null; reload: () => void; setData: (data: T) => void };

type Settled<T> = { key: string; ok: true; data: T } | { key: string; ok: false; error: string };

export function useCall<K extends ApiName>(
  name: K,
  req: ApiReq<K>,
  options: { skip?: boolean; keepPrevious?: boolean } = {},
): Loaded<ApiRes<K>> & { idle: boolean } {
  const [nonce, setNonce] = useState(0);
  const [settled, setSettled] = useState<Settled<ApiRes<K>> | null>(null);
  const reqKey = JSON.stringify(req);
  const key = `${name}|${reqKey}|${nonce}`;
  const skip = options.skip === true;

  useEffect(() => {
    if (skip) return;
    let cancelled = false;
    const request: ApiReq<K> = req;
    call(name, request).then(
      (data) => {
        if (!cancelled) setSettled({ key, ok: true, data });
      },
      (error: unknown) => {
        if (!cancelled) setSettled({ key, ok: false, error: errorMessage(error) });
      },
    );
    return () => {
      cancelled = true;
    };
    // req is identified by its serialised key, since its object identity changes every render.
  }, [key, skip]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((data: ApiRes<K>) => setSettled({ key, ok: true, data }), [key]);

  if (skip) return { state: "loading", data: null, error: null, reload, setData, idle: true };
  if (settled && settled.key !== key && settled.ok && options.keepPrevious === true) {
    return { state: "ready", data: settled.data, error: null, reload, setData, idle: false };
  }
  if (!settled || settled.key !== key) {
    return { state: "loading", data: null, error: null, reload, setData, idle: false };
  }
  if (!settled.ok) return { state: "error", data: null, error: settled.error, reload, setData, idle: false };
  return { state: "ready", data: settled.data, error: null, reload, setData, idle: false };
}

export function useAction(): {
  busy: boolean;
  error: string | null;
  run: <T>(fn: () => Promise<T>) => Promise<{ ok: true; value: T } | { ok: false }>;
  setError: (message: string | null) => void;
} {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> => {
    setBusy(true);
    setError(null);
    try {
      const value = await fn();
      return { ok: true, value };
    } catch (caught) {
      setError(errorMessage(caught));
      return { ok: false };
    } finally {
      setBusy(false);
    }
  }, []);
  return { busy, error, run, setError };
}
