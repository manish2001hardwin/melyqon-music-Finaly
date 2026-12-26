import { create } from "zustand";
import { getT } from "../i18n";
import { capabilities, downloader } from "../lib/api";
import type { Track } from "../lib/types";
import { toast } from "./ui";

interface Job {
  status: "queued" | "downloading";
  /** 0..1 */
  progress: number;
}

interface DownloadsState {
  status: "idle" | "loading" | "ready";
  /** Saved tracks, newest first. */
  tracks: Track[];
  /** Bytes on disk by track id; also the quick "is it saved?" lookup. */
  sizes: Record<string, number>;
  /** Downloads waiting or running, by track id. */
  jobs: Record<string, Job>;
  load: () => Promise<void>;
  download: (tracks: Track | Track[]) => void;
  cancel: (id: string) => void;
  remove: (id: string) => Promise<void>;
  removeAll: () => Promise<void>;
}

// One download at a time: it keeps the phone's connection for playback and every file finishing in order.
const queue: Track[] = [];
const aborts = new Map<string, AbortController>();
let running = false;
// What the toast at the end of a run reports.
let batch = { done: 0, failed: 0, lastTitle: "", lastError: "" };

const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : getT().downloads.unknownError);

export const useDownloads = create<DownloadsState>((set, get) => {
  async function pump() {
    if (running) return;
    running = true;
    while (queue.length) {
      const track = queue.shift()!;
      if (!get().jobs[track.id]) continue; // cancelled while waiting
      const controller = new AbortController();
      aborts.set(track.id, controller);
      set((s) => ({ jobs: { ...s.jobs, [track.id]: { status: "downloading", progress: 0 } } }));
      let last = 0;
      try {
        const file = await downloader.download(
          track,
          (progress) => {
            // The bridge reports after every piece; the screen doesn't need that many updates.
            const now = Date.now();
            if (progress < 1 && now - last < 250) return;
            last = now;
            set((s) => (s.jobs[track.id] ? { jobs: { ...s.jobs, [track.id]: { status: "downloading", progress } } } : s));
          },
          controller.signal,
        );
        set((s) => ({
          tracks: [file.track, ...s.tracks.filter((t) => t.id !== file.track.id)],
          sizes: { ...s.sizes, [file.track.id]: file.size },
        }));
        batch.done++;
        batch.lastTitle = track.title;
      } catch (e) {
        if (!controller.signal.aborted) {
          batch.failed++;
          batch.lastTitle = track.title;
          batch.lastError = errorText(e);
        }
      } finally {
        aborts.delete(track.id);
        set((s) => {
          const jobs = { ...s.jobs };
          delete jobs[track.id];
          return { jobs };
        });
      }
    }
    running = false;
    report();
  }

  function report() {
    const t = getT().downloads;
    const { done, failed, lastTitle, lastError } = batch;
    batch = { done: 0, failed: 0, lastTitle: "", lastError: "" };
    if (failed === 1 && done === 0) toast(t.failed(lastTitle, lastError), "error");
    else if (failed > 0) toast(t.someFailed(done, failed), "error");
    else if (done === 1) toast(t.done(lastTitle));
    else if (done > 1) toast(t.doneMany(done));
  }

  return {
    status: "idle",
    tracks: [],
    sizes: {},
    jobs: {},

    load: async () => {
      if (!capabilities.downloads) return;
      set({ status: "loading" });
      try {
        const files = await downloader.list();
        set({
          status: "ready",
          tracks: files.map((f) => f.track),
          sizes: Object.fromEntries(files.map((f) => [f.track.id, f.size])),
        });
      } catch {
        set({ status: "ready" });
      }
    },

    download: (input) => {
      if (!capabilities.downloads) return;
      const t = getT().downloads;
      const s = get();
      const fresh = (Array.isArray(input) ? input : [input]).filter(
        (track, i, all) => s.sizes[track.id] === undefined && !s.jobs[track.id] && all.findIndex((x) => x.id === track.id) === i,
      );
      if (!fresh.length) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return toast(t.offline, "error");
      set((st) => ({ jobs: { ...st.jobs, ...Object.fromEntries(fresh.map((track) => [track.id, { status: "queued" as const, progress: 0 }])) } }));
      queue.push(...fresh);
      toast(fresh.length === 1 ? t.started(fresh[0].title) : t.startedMany(fresh.length));
      void pump();
    },

    cancel: (id) => {
      const job = get().jobs[id];
      if (!job) return;
      if (job.status === "downloading") aborts.get(id)?.abort();
      else {
        const at = queue.findIndex((track) => track.id === id);
        if (at >= 0) queue.splice(at, 1);
        set((s) => {
          const jobs = { ...s.jobs };
          delete jobs[id];
          return { jobs };
        });
      }
    },

    remove: async (id) => {
      try {
        await downloader.remove(id);
      } catch (e) {
        return toast(errorText(e), "error");
      }
      set((s) => {
        const sizes = { ...s.sizes };
        delete sizes[id];
        return { tracks: s.tracks.filter((track) => track.id !== id), sizes };
      });
      toast(getT().downloads.removed);
    },

    removeAll: async () => {
      for (const track of get().tracks) await downloader.remove(track.id).catch(() => {});
      // Show what is really left, in case a file couldn't be removed.
      const left = await downloader.list().catch(() => []);
      set({ tracks: left.map((f) => f.track), sizes: Object.fromEntries(left.map((f) => [f.track.id, f.size])) });
      toast(getT().downloads.removedAll);
    },
  };
});
