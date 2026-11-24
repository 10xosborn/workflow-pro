import { useQueryClient } from '@tanstack/react-query';
import { useNetworkState } from 'expo-network';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { getSupabase } from '@/lib/supabase';

import { savedAnchor, takeAnchor, type Anchor, type AnchorStore } from './anchor';
import { dismiss, enqueue, notAcceptedFor, runOutbox, sendAgain, waitingFor, type NewCommand, type OutboxStore, type QueuedCommand, type SendResult } from './outbox';
import { outboxTransport, sendReferencePhoto, supabaseOutboxClient, type OutboxClient, type PhoneClock } from './transport';

// The outbox at work (PLAN.md section 12; P3 build sheet, step 5): it runs once signed in, whenever
// the app comes back to the front and the clock anchor is taken again, whenever the connection
// comes back, straight after anything is saved, and again when the next retry is due. A run that
// sends something refreshes the contract screens, which then show what the server recorded.

export type OutboxDeps = {
  openStore: () => Promise<OutboxStore>;
  client: () => OutboxClient;
  clock: PhoneClock;
  anchors: AnchorStore;
  readFile: (uri: string) => Promise<ArrayBuffer>;
  deleteFile: (uri: string) => Promise<void>;
  /** The background pass on Android while someone is signed in (background-task.native.ts); tests leave it out. */
  background?: { start: () => Promise<void>; stop: () => Promise<void> };
  /** Who the session now belongs to, so a pass never sends one account's commands under another's sign-in. */
  sessionUserId?: () => Promise<string | null>;
};

/** The phone's pieces, loaded only when the app runs, so tests pass their own and never load SQLite. */
function phoneDeps(): OutboxDeps {
  const platform = require('./platform') as typeof import('./platform');
  const background = require('./background-task') as typeof import('./background-task');
  return {
    openStore: platform.openOutboxStore,
    client: () => supabaseOutboxClient(getSupabase()),
    clock: platform.phoneClock,
    anchors: platform.anchorStore,
    readFile: platform.readPhotoFile,
    deleteFile: platform.deletePhotoFile,
    background: { start: background.startBackgroundSending, stop: background.stopBackgroundSending },
    sessionUserId: async () => (await getSupabase().auth.getSession()).data.session?.user.id ?? null,
  };
}

export type Outbox = {
  /** The store has opened, so the lists below are what the phone holds. */
  ready: boolean;
  /** This account's commands still to send ("Saved on your phone"), oldest first. */
  waiting: QueuedCommand[];
  /** This account's "Not accepted" list. */
  notAccepted: QueuedCommand[];
  /** The phone's last clock anchor, for each capture to carry. */
  anchor: Anchor | null;
  phoneClock: PhoneClock;
  save(command: Omit<NewCommand, 'userId'>): Promise<void>;
  sendAgain(id: string): Promise<void>;
  dismiss(id: string): Promise<void>;
  /** Takes a fresh anchor, as before an online check-in, and answers with the one the phone holds. */
  refreshAnchor(): Promise<Anchor | null>;
  /** Sends a spot's reference photo now, with signal; its file goes once the server has it. */
  sendReferencePhoto(args: Record<string, unknown>, file: string): Promise<SendResult>;
  /** Removes this account's commands, and their photo files, from the phone, as deleting the account does. */
  forget(): Promise<void>;
};

const OutboxContext = createContext<Outbox | null>(null);

const longestWaitMs = 15 * 60 * 1000;

export function OutboxProvider({ userId, deps: given, children }: { userId: string; deps?: OutboxDeps; children: ReactNode }) {
  const deps = useMemo(() => given ?? phoneDeps(), [given]);
  const queryClient = useQueryClient();
  const network = useNetworkState();
  const connected = network.isConnected !== false && network.isInternetReachable !== false;
  const [store, setStore] = useState<OutboxStore | null>(null);
  const [commands, setCommands] = useState<QueuedCommand[]>([]);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const running = useRef(false);
  const again = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Signed out (unmounted), a pass still running sends nothing more and schedules nothing.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refreshAnchor = useCallback(async () => {
    const fresh = await takeAnchor(deps.client(), deps.clock, deps.anchors);
    const held = fresh ?? (await savedAnchor(deps.anchors));
    setAnchor(held);
    return held;
  }, [deps]);

  const run = useCallback(async (retryNow = false) => {
    if (store === null || !mounted.current) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    try {
      let fresh = retryNow;
      do {
        again.current = false;
        if (!mounted.current) return;
        if (deps.sessionUserId && (await deps.sessionUserId()) !== userId) return;
        const report = await runOutbox(store, outboxTransport(deps.client(), deps.clock, deps.readFile), userId, Date.now(), {
          deleteFile: deps.deleteFile,
          retryNow: fresh,
        });
        fresh = false;
        if (report.sent > 0) await queryClient.invalidateQueries({ queryKey: ['contract-overview'] });
      } while (again.current);
      if (!mounted.current) return;
      const saved = await store.all();
      setCommands(saved);
      // Wake for the next retry that's due, at most 15 minutes off.
      const next = waitingFor(saved, userId).reduce((soonest, command) => Math.min(soonest, command.nextAttemptAt), Number.POSITIVE_INFINITY);
      if (timer.current) clearTimeout(timer.current);
      timer.current = Number.isFinite(next) ? setTimeout(() => void run(), Math.min(Math.max(next - Date.now(), 1000), longestWaitMs)) : null;
    } finally {
      running.current = false;
    }
  }, [store, deps, userId, queryClient]);

  useEffect(() => {
    let live = true;
    void deps.openStore().then(async (opened) => {
      if (!live) return;
      setStore(opened);
      setCommands(await opened.all());
    });
    void savedAnchor(deps.anchors).then((held) => live && setAnchor(held));
    return () => {
      live = false;
    };
  }, [deps]);

  // Signed in, check-ins and check-outs also send in the background on Android; signing out stops it.
  useEffect(() => {
    void deps.background?.start().catch(() => {});
    return () => void deps.background?.stop().catch(() => {});
  }, [deps]);

  // Signed in with the store open, and again each time the connection comes back, when tries made
  // without one no longer keep anything waiting.
  useEffect(() => {
    if (store === null || !connected) return;
    void refreshAnchor().then(() => run(true));
  }, [store, connected, refreshAnchor, run]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshAnchor().then(() => run());
    });
    return () => {
      subscription.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [refreshAnchor, run]);

  const value = useMemo<Outbox>(
    () => ({
      ready: store !== null,
      waiting: waitingFor(commands, userId),
      notAccepted: notAcceptedFor(commands, userId),
      anchor,
      phoneClock: deps.clock,
      save: async (command) => {
        if (store === null) throw new Error('outbox not ready');
        await enqueue(store, { ...command, userId }, Date.now());
        setCommands(await store.all());
        void run();
      },
      sendAgain: async (id) => {
        if (store === null) return;
        await sendAgain(store, id, Date.now());
        setCommands(await store.all());
        void run();
      },
      dismiss: async (id) => {
        if (store === null) return;
        await dismiss(store, id, deps.deleteFile);
        setCommands(await store.all());
      },
      refreshAnchor,
      sendReferencePhoto: async (args, file) => {
        const result = await sendReferencePhoto(deps.client(), deps.clock, deps.readFile, args, file);
        if (result.ok) await deps.deleteFile(file).catch(() => {});
        return result;
      },
      forget: async () => {
        if (store === null) return;
        for (const command of (await store.all()).filter((saved) => saved.userId === userId)) {
          if (command.file !== undefined) await deps.deleteFile(command.file).catch(() => {});
          await store.remove(command.id);
        }
        setCommands(await store.all());
      },
    }),
    [store, commands, userId, anchor, deps, run, refreshAnchor],
  );

  return <OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>;
}

export function useOutbox(): Outbox {
  const outbox = useContext(OutboxContext);
  if (outbox === null) throw new Error('useOutbox needs an OutboxProvider');
  return outbox;
}
