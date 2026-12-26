import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { sanitizeTrack } from "../../../server/src/library";
import { resetSessions } from "../../../server/src/search";
import { VIDEO_ID } from "../../../server/src/types";
import type { DownloadedFile, Downloader } from "../lib/apiTypes";
import type { Track } from "../lib/types";
import { forgetUrl, resolveAudio } from "./streams";

/**
 * Songs saved on the phone for offline listening (Android only).
 *
 * A download resolves the track's audio exactly like playback does (streams.ts), then copies it into the app's private
 * storage in small pieces: YouTube serves a stream by byte range, so each piece is its own request, written to
 * `downloads/<id>.part` and renamed to `downloads/<id>.m4a` once complete. `downloads/downloads.json` lists what is
 * saved. Playback then asks `localAudioUrl` first and only goes online when the track isn't saved.
 *
 * iOS plays through its own native player, which can't read the web view's file URLs, so downloads stay Android-only.
 */

const enabled = Capacitor.getPlatform() === "android";

const DIR = "downloads";
const INDEX = `${DIR}/index.json`;
const INDEX_TMP = `${DIR}/index.tmp.json`;
const where = { directory: Directory.Data } as const;

/** Piece size. Small enough to keep memory low and to stay under YouTube's per-request limits. */
const CHUNK = 1024 * 1024;
const CHUNK_TRIES = 3;
/** How many times one download may ask YouTube for a fresh link after being refused (expired or stale session). */
const MAX_REFRESHES = 2;

interface Entry extends DownloadedFile {
  /** Path inside the app's data directory. */
  file: string;
}

const index = new Map<string, Entry>();
/** Local URLs handed to the player, so a playback error can be traced back to the track. */
const handedOut = new Map<string, string>();
/** Tracks whose saved copy just failed to play: stream them once instead of looping on a broken file. */
const bypass = new Set<string>();

async function readText(path: string): Promise<string | null> {
  try {
    const { data } = await Filesystem.readFile({ path, encoding: Encoding.UTF8, ...where });
    return typeof data === "string" ? data : await data.text();
  } catch {
    return null;
  }
}

const isEntry = (v: unknown): v is Entry => {
  const e = v as Entry | null;
  return !!e && typeof e.file === "string" && typeof e.size === "number" && !!e.track && VIDEO_ID.test(String(e.track.id));
};

async function load() {
  try {
    const raw = (await readText(INDEX)) ?? (await readText(INDEX_TMP));
    const files = (JSON.parse(raw ?? "{}") as { files?: unknown[] }).files;
    for (const e of Array.isArray(files) ? files : []) {
      if (isEntry(e)) index.set(e.track.id, { track: sanitizeTrack(e.track), size: e.size, at: Number(e.at) || 0, file: e.file });
    }
  } catch {
    /* no downloads yet, or an unreadable index: start empty */
  }
  // A download that was cut off (app closed, phone restarted) leaves its half file behind.
  try {
    const { files } = await Filesystem.readdir({ path: DIR, ...where });
    for (const f of files) if (f.name.endsWith(".part")) await Filesystem.deleteFile({ path: `${DIR}/${f.name}`, ...where }).catch(() => {});
  } catch {
    /* no downloads folder yet */
  }
}

const ready: Promise<void> = enabled ? load() : Promise.resolve();

// Saves run one after another, so two quick changes can't overwrite each other's index.
let saving: Promise<void> = Promise.resolve();

function saveIndex(): Promise<void> {
  saving = saving
    .catch(() => {})
    .then(async () => {
      const json = JSON.stringify({ version: 1, files: [...index.values()] });
      await Filesystem.writeFile({ path: INDEX_TMP, data: json, encoding: Encoding.UTF8, recursive: true, ...where });
      await Filesystem.deleteFile({ path: INDEX, ...where }).catch(() => {});
      await Filesystem.rename({ from: INDEX_TMP, to: INDEX, directory: Directory.Data, toDirectory: Directory.Data });
    });
  return saving;
}

const publicFile = ({ track, size, at }: Entry): DownloadedFile => ({ track, size, at });

/**
 * Android hands binary responses over as base64 wrapped in lines (and some versions add a "data:…;base64," prefix).
 * Only the base64 characters count, both for the byte count and for writing the file.
 */
function cleanBase64(raw: string): string {
  const comma = raw.startsWith("data:") ? raw.indexOf(",") : -1;
  return (comma >= 0 ? raw.slice(comma + 1) : raw).replace(/\s+/g, "");
}

/** Bytes in a (clean) base64 string. */
function base64Bytes(b64: string): number {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

const header = (headers: Record<string, string> | undefined, name: string): string | undefined => {
  for (const [k, v] of Object.entries(headers ?? {})) if (k.toLowerCase() === name) return v;
  return undefined;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function checkAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
}

class Refused extends Error {}

interface Piece {
  /** base64 */
  data: string;
  bytes: number;
  /** Size of the whole file, when the server said. */
  total: number;
  /** The server ignored the range and sent everything. */
  whole: boolean;
  /** Nothing left after this offset. */
  past: boolean;
}

async function getPiece(url: string, from: number): Promise<Piece> {
  const res = await CapacitorHttp.get({
    url,
    headers: { Range: `bytes=${from}-${from + CHUNK - 1}`, "User-Agent": navigator.userAgent },
    responseType: "blob",
    connectTimeout: 15_000,
    readTimeout: 30_000,
  });
  if (res.status === 416) return { data: "", bytes: 0, total: 0, whole: false, past: true };
  if (res.status === 403 || res.status === 410 || res.status === 401) throw new Refused(`HTTP ${res.status}`);
  if (res.status !== 200 && res.status !== 206) throw new Error(`HTTP ${res.status}`);
  if (typeof res.data !== "string") throw new Error("The phone returned data in an unexpected format.");
  const data = cleanBase64(res.data);
  const bytes = base64Bytes(data);
  if (res.status === 200) return { data, bytes, total: bytes, whole: true, past: false };
  // "bytes 0-1048575/4123456"
  const range = /bytes\s+(\d+)-(\d+)\/(\d+|\*)/.exec(header(res.headers, "content-range") ?? "");
  if (range && (Number(range[1]) !== from || Number(range[2]) - Number(range[1]) + 1 !== bytes)) {
    // What arrived isn't the piece that was asked for (or isn't all of it): never write it into the file.
    throw new Error(`Corrupt piece: expected ${range[1]}-${range[2]}, got ${bytes} bytes from ${from}.`);
  }
  const total = Number(range?.[3] ?? 0) || 0;
  return { data, bytes, total, whole: false, past: false };
}

async function removeQuietly(path: string) {
  await Filesystem.deleteFile({ path, ...where }).catch(() => {});
}

async function download(track: Track, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<DownloadedFile> {
  await ready;
  if (!enabled) throw new Error("Downloads are only available on Android.");
  const clean = sanitizeTrack(track);
  const id = clean.id;
  if (!VIDEO_ID.test(id)) throw new Error("Invalid track.");
  checkAborted(signal);

  let audio = await resolveAudio(id);
  const ext = audio.mime === "audio/webm" ? "webm" : "m4a";
  const file = `${DIR}/${id}.${ext}`;
  const part = `${DIR}/${id}.part`;

  await Filesystem.mkdir({ path: DIR, recursive: true, ...where }).catch(() => {});
  await removeQuietly(part);

  let offset = 0;
  let total = Number(new URL(audio.url).searchParams.get("clen")) || 0;
  let refreshes = 0;
  let tries = 0;

  try {
    for (;;) {
      checkAborted(signal);
      let piece: Piece;
      try {
        piece = await getPiece(audio.url, offset);
        tries = 0;
      } catch (e) {
        if (e instanceof Refused && refreshes < MAX_REFRESHES) {
          // The link expired or YouTube dropped the session: get a fresh one and carry on from the same byte.
          refreshes++;
          forgetUrl(audio.url);
          resetSessions();
          audio = await resolveAudio(id);
          continue;
        }
        if (!(e instanceof Refused) && ++tries < CHUNK_TRIES) {
          await sleep(800 * tries);
          continue;
        }
        throw e;
      }

      if (piece.past) {
        if (offset > 0) break; // asked past the end: everything is there
        throw new Error("Empty download.");
      }
      if (piece.whole) {
        // The server ignored the range and sent the whole file: it replaces whatever was written.
        await Filesystem.writeFile({ path: part, data: piece.data, ...where });
        offset = piece.bytes;
        total = piece.bytes;
        onProgress(1);
        break;
      }
      if (piece.total) total = piece.total;
      if (!piece.bytes) throw new Error("Empty download.");
      if (offset === 0) await Filesystem.writeFile({ path: part, data: piece.data, ...where });
      else await Filesystem.appendFile({ path: part, data: piece.data, ...where });
      offset += piece.bytes;
      onProgress(total ? Math.min(1, offset / total) : 0);
      // Without a known size, a short piece is the last one.
      if (!total && piece.bytes < CHUNK) {
        total = offset;
        break;
      }
      if (total && offset >= total) break;
    }

    checkAborted(signal);
    const { size } = await Filesystem.stat({ path: part, ...where });
    if (!size || (total && size !== total)) throw new Error(`The download was incomplete (${size} of ${total || "?"} bytes).`);
    await removeQuietly(file);
    await Filesystem.rename({ from: part, to: file, directory: Directory.Data, toDirectory: Directory.Data });

    const entry: Entry = { track: clean, size, at: Date.now(), file };
    index.set(id, entry);
    bypass.delete(id);
    await saveIndex();
    onProgress(1);
    return publicFile(entry);
  } catch (e) {
    await removeQuietly(part);
    throw e;
  }
}

export const downloader: Downloader = {
  list: async () => {
    await ready;
    return [...index.values()].sort((a, b) => b.at - a.at).map(publicFile);
  },
  download,
  remove: async (id) => {
    await ready;
    const entry = index.get(id);
    if (!entry) return;
    index.delete(id);
    await saveIndex();
    await removeQuietly(entry.file);
  },
};

/** The saved copy's URL for the player, or null when the track isn't saved (or its copy just failed to play). */
export async function localAudioUrl(id: string): Promise<string | null> {
  if (!enabled) return null;
  await ready;
  const entry = index.get(id);
  if (!entry) return null;
  if (bypass.delete(id)) return null;
  try {
    const { uri } = await Filesystem.getUri({ path: entry.file, ...where });
    const url = Capacitor.convertFileSrc(uri);
    handedOut.set(url, id);
    return url;
  } catch {
    return null;
  }
}

/** The saved track (for showing its details without going online). */
export async function savedTrack(id: string): Promise<Track | null> {
  if (!enabled) return null;
  await ready;
  return index.get(id)?.track ?? null;
}

/**
 * The player couldn't play `url`. When that is a saved copy, stream the track instead for the next try, and forget the
 * copy if its file is really gone (cleared storage, a restored backup).
 */
export function savedCopyFailed(url: string) {
  const id = handedOut.get(url);
  if (!id) return;
  bypass.add(id);
  const entry = index.get(id);
  if (!entry) return;
  void Filesystem.stat({ path: entry.file, ...where }).catch(async () => {
    index.delete(id);
    await saveIndex().catch(() => {});
  });
}
