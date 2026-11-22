import { ClockCounterClockwiseIcon, HeartIcon, MagnifyingGlassIcon, PlayIcon } from "@phosphor-icons/react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Artwork } from "../components/Artwork";
import { PageHeader, Section } from "../components/Page";
import { TrackList, TrackListSkeleton } from "../components/TrackList";
import { useT } from "../i18n";
import { api } from "../lib/api";
import { paths } from "../lib/routes";
import type { HomeFeedSection, Track } from "../lib/types";
import { usePlayer } from "../player/player";
import { useAppearance } from "../stores/appearance";
import { useLibrary } from "../stores/library";

const DISCOVERY_CATEGORIES = [
  { title: "Hindi Songs", query: "Hindi hit songs", tone: "from-orange-500/90 to-rose-600/90", mark: "हि" },
  { title: "Romantic", query: "Bollywood romantic songs", tone: "from-pink-500/90 to-fuchsia-700/90", mark: "♥" },
  { title: "Punjabi", query: "Punjabi hit songs", tone: "from-amber-500/90 to-orange-700/90", mark: "ਪੰ" },
  { title: "Party", query: "Hindi Bollywood party songs", tone: "from-violet-500/90 to-indigo-700/90", mark: "♫" },
  { title: "Indie India", query: "Indian indie songs", tone: "from-cyan-500/90 to-blue-700/90", mark: "IN" },
  { title: "Devotional", query: "Hindi devotional bhajan", tone: "from-emerald-500/90 to-teal-700/90", mark: "ॐ" },
  { title: "90s Classics", query: "90s Bollywood songs", tone: "from-yellow-500/90 to-red-600/90", mark: "90s" },
  { title: "Latest Bollywood", query: "latest Bollywood songs", tone: "from-sky-500/90 to-violet-700/90", mark: "NEW" },
] as const;

function Shortcut({ to, label, tracks, cover }: { to: string; label: string; tracks: Track[]; cover: ReactNode }) {
  const playList = usePlayer((s) => s.playList);
  const t = useT();
  return (
    <div className="group relative flex h-14 items-center gap-3 overflow-hidden rounded-[12px] bg-surface-2 pr-2 transition-colors hover:bg-surface-3 md:h-16">
      <Link to={to} className="absolute inset-0" aria-label={label} />
      <span className="pointer-events-none size-14 shrink-0 overflow-hidden md:size-16">{cover}</span>
      <span className="pointer-events-none min-w-0 flex-1 truncate text-[13px] font-semibold md:text-sm">{label}</span>
      {tracks.length > 0 && (
        <button
          type="button"
          onClick={() => playList(tracks, 0)}
          aria-label={t.common.playX(label)}
          className="relative z-10 hidden size-10 shrink-0 place-items-center rounded-full bg-accent text-accent-ink opacity-0 shadow-[0_6px_18px_rgb(0_0_0/0.35)] transition-[opacity,transform] duration-200 ease-out-expo group-hover:opacity-100 hover:scale-105 active:scale-95 md:grid"
        >
          <PlayIcon size={18} weight="fill" />
        </button>
      )}
    </div>
  );
}

function RecentCard({ track, onPlay }: { track: Track; onPlay: () => void }) {
  return (
    <button type="button" onClick={onPlay} className="group flex w-36 shrink-0 snap-start flex-col gap-2 text-left md:w-44">
      <span className="relative block">
        <Artwork src={track.art} fallback={track.thumb} className="aspect-square w-full rounded-[14px]" />
        <span className="absolute right-2 bottom-2 grid size-11 translate-y-1 place-items-center rounded-full bg-accent text-accent-ink opacity-0 shadow-[0_8px_20px_rgb(0_0_0/0.4)] transition-[opacity,transform] duration-200 ease-out-expo group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:opacity-100">
          <PlayIcon size={20} weight="fill" />
        </span>
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{track.title}</span>
        <span className="block truncate text-xs text-fg-2">{track.artist}</span>
      </span>
    </button>
  );
}

export default function Home() {
  const { favorites, playlists, history, status } = useLibrary();
  const playList = usePlayer((s) => s.playList);
  const navigate = useNavigate();
  const t = useT();
  const show = useAppearance();
  const [feed, setFeed] = useState<HomeFeedSection[]>([]);
  const [feedStatus, setFeedStatus] = useState<"loading" | "ready" | "error">("loading");

  const loadFeed = () => {
    setFeedStatus("loading");
    api.home()
      .then((sections) => { setFeed(sections); setFeedStatus("ready"); })
      .catch(() => setFeedStatus("error"));
  };

  useEffect(() => { loadFeed(); }, []);

  return (
    <div className="pb-8">
      <PageHeader actions={
        <button type="button" onClick={() => navigate(paths.search)} aria-label={t.common.searchMusic} title={t.common.searchMusic} className="grid size-10 place-items-center rounded-full text-fg-2 transition-colors hover:bg-surface-3 hover:text-fg">
          <MagnifyingGlassIcon size={21} />
        </button>
      } />

      <div className="px-4 pt-2 pb-6 md:px-6 md:pt-8">
        <h1 className="text-[28px] leading-tight font-semibold tracking-tight md:text-4xl">{t.time.greeting(new Date().getHours())}</h1>
      </div>

      <div className="flex flex-col gap-10">
        <Section title="Explore your music">
          <div className="grid grid-cols-2 gap-3 px-4 md:grid-cols-4 md:px-6">
            {DISCOVERY_CATEGORIES.map((category) => (
              <Link
                key={category.title}
                to={`${paths.search}?q=${encodeURIComponent(category.query)}`}
                className={`relative flex min-h-24 items-end overflow-hidden rounded-xl bg-gradient-to-br ${category.tone} p-3 text-left shadow-sm transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:min-h-28`}
              >
                <span className="absolute -top-3 -right-1 select-none text-6xl font-black leading-none text-white/15">{category.mark}</span>
                <span className="relative z-10 text-base font-bold tracking-tight text-white drop-shadow-sm">{category.title}</span>
              </Link>
            ))}
          </div>
        </Section>
        {feedStatus === "loading" && (
          <div className="flex flex-col gap-8">
            {[0, 1, 2].map((item) => (
              <section key={item} className="flex flex-col gap-3">
                <div className="skeleton mx-4 h-6 w-40 rounded-full md:mx-6" />
                <TrackListSkeleton rows={4} />
              </section>
            ))}
          </div>
        )}

        {feedStatus === "error" && (
          <div className="mx-4 flex flex-col items-start gap-3 rounded-2xl bg-surface-2 p-5 ring-1 ring-line md:mx-6">
            <p className="font-semibold">{t.home.discoveryUnavailable}</p>
            <p className="text-sm text-fg-2">{t.home.discoveryUnavailableBody}</p>
            <button type="button" onClick={loadFeed} className="rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink">{t.common.retry}</button>
          </div>
        )}

        {feed.map((section) => (
          <Section key={section.title} title={section.title} action={
            <button type="button" onClick={() => playList(section.tracks, 0)} className="text-sm font-medium text-fg-2 hover:text-fg">
              {t.common.playAll}
            </button>
          }>
            <div className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 md:scroll-px-6 md:gap-5 md:px-6">
              {section.tracks.slice(0, 12).map((track, i) => (
                <RecentCard key={`${section.title}:${track.id}`} track={track} onPlay={() => playList(section.tracks, i)} />
              ))}
            </div>
          </Section>
        ))}

        {status === "loading" && <TrackListSkeleton rows={4} />}

        {status === "ready" && show.homeShortcuts && (favorites.length > 0 || history.length > 0 || playlists.length > 0) && (
          <div className="grid grid-cols-2 gap-2 px-4 md:px-6 lg:grid-cols-3 2xl:grid-cols-4">
            {favorites.length > 0 && <Shortcut to={paths.favorites} label={t.nav.favorites} tracks={favorites} cover={<span className="grid size-full place-items-center bg-accent-soft text-accent-text"><HeartIcon size={24} weight="fill" /></span>} />}
            {history.length > 0 && <Shortcut to={paths.history} label={t.nav.recentlyPlayed} tracks={history} cover={<span className="grid size-full place-items-center bg-surface-3 text-fg-2"><ClockCounterClockwiseIcon size={24} /></span>} />}
            {playlists.slice(0, 6).map((p) => <Shortcut key={p.id} to={paths.playlist(p.id)} label={p.name} tracks={p.tracks} cover={<Artwork src={p.tracks[0]?.thumb} className="size-full" />} />)}
          </div>
        )}

        {status === "ready" && show.homeRecent && history.length > 0 && (
          <Section title={t.nav.recentlyPlayed} action={<Link to={paths.history} className="text-sm font-medium text-fg-2 hover:text-fg">{t.home.seeAll}</Link>}>
            <div className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 md:scroll-px-6 md:px-6">
              {history.slice(0, 16).map((track, i) => <RecentCard key={track.id} track={track} onPlay={() => playList(history, i)} />)}
            </div>
          </Section>
        )}

        {status === "ready" && show.homeFavorites && favorites.length > 0 && (
          <Section title={t.home.yourFavorites} action={<Link to={paths.favorites} className="text-sm font-medium text-fg-2 hover:text-fg">{t.home.seeAll}</Link>}>
            <div className="px-2 md:px-3"><TrackList tracks={favorites.slice(0, 5)} context={favorites} header={false} showAlbum={false} /></div>
          </Section>
        )}

        {feedStatus === "ready" && feed.length === 0 && status === "ready" && !favorites.length && !playlists.length && !history.length && (
          <div className="mx-4 rounded-2xl bg-surface-2 p-6 text-sm text-fg-2 ring-1 ring-line md:mx-6">{t.home.discoveryEmpty}</div>
        )}
      </div>
    </div>
  );
}
