import { createClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { en } from './catalog.ts';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
export const api = createClient(url || 'http://127.0.0.1:54321', key || 'unconfigured', {
  auth: { detectSessionInUrl: false },
});

export type Actor = {
  person: string;
  board: boolean;
  member: boolean;
  internal: boolean;
  external: boolean;
  fresh: boolean;
};

export const Workspace = createContext<{
  actor: Actor;
  epoch: number;
  refresh: () => void;
  signOut: () => Promise<void>;
} | null>(null);

export function useWorkspace() {
  const state = useContext(Workspace);
  if (!state) throw new Error('Workspace is unavailable');
  return state;
}

type Result<T> = { data: T | null; error: { message: string; code?: string } | null };

function displayError(message: string, code?: string) {
  if (code === '42501') return en.unavailable;
  if (code === '23505') return 'That name or value is already in use.';
  if (code === '40001' || code === '23514') {
    return /^(new row|value for domain|check constraint|violates)/i.test(message)
      ? 'Check the entered values and try again.' : message;
  }
  return en.failed;
}

export async function data<T>(request: PromiseLike<Result<T>>): Promise<T> {
  const result = await request;
  if (result.error) throw new Error(displayError(result.error.message, result.error.code));
  return result.data as T;
}

export async function rpc<T>(name: string, args?: Record<string, unknown>) {
  return data<T>(api.rpc(name, args));
}

export function useResource<T>(key: string, load: () => Promise<T>) {
  const { epoch } = useWorkspace();
  const [state, setState] = useState<{ key: string; value?: T; error?: string }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    load().then(value => {
      if (active) setState({ key, value });
    }).catch(error => {
      if (active) setState({ key, error: error instanceof Error ? error.message : en.failed });
    });
    return () => { active = false; };
  // The request is identified by its route/filter key and workspace revision.
  }, [key, epoch, retry]);
  const result = state?.key === key ? state : undefined;
  return { value: result?.value, error: result?.error, retry: () => setRetry(count => count + 1) };
}

export function useInvalidation(topic?: string) {
  const { refresh } = useWorkspace();
  useEffect(() => {
    if (!topic) return;
    let channel: ReturnType<typeof api.channel> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function invalidate() {
      clearTimeout(timer);
      timer = setTimeout(refresh, 75);
    }
    function syncVisibility() {
      if (document.hidden) {
        if (channel) void api.removeChannel(channel);
        channel = undefined;
        return;
      }
      if (!channel) {
        channel = api.channel(topic!, { config: { private: true } })
          .on('broadcast', { event: 'refresh' }, invalidate)
          .subscribe(status => {
            if (status === 'SUBSCRIBED') invalidate();
          });
      }
    }
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => {
      clearTimeout(timer);
      if (channel) void api.removeChannel(channel);
      document.removeEventListener('visibilitychange', syncVisibility);
    };
  }, [topic, refresh]);
}

export function useMutation() {
  const { refresh } = useWorkspace();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(operation: () => Promise<T>, done?: (value: T) => void) => {
    setError('');
    setBusy(true);
    try {
      const value = await operation();
      refresh();
      done?.(value);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : en.failed);
    } finally {
      setBusy(false);
    }
  }, [refresh]);
  return { error, busy, run };
}

export async function binaryFunction(name: string, body: unknown) {
  const { data: { session } } = await api.auth.getSession();
  if (!configured || !session) throw new Error(en.unavailable);
  const endpoint = new URL('/functions/v1/' + name,url);
  const response = await fetch(endpoint,{
    method: 'POST',cache: 'no-store',headers: {
      'Authorization': 'Bearer ' + session.access_token,'apikey': key,'Content-Type': 'application/json',
    },body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(en.unavailable);
  return response.blob();
}
