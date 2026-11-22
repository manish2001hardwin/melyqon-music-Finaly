import type { Track } from "../lib/types.js";

const normalize = (value: string): string =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(feat|ft)\b\.?\s*.*$/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function artistsOf(track: Track): string[] {
  return [...new Set(track.artist.split(/,|\s+&\s+|\s+and\s+/i).map(normalize).filter(Boolean))];
}

/**
 * Keeps YouTube Music radio relevance as the baseline, then reorders it using this
 * listener's own favorites and recent listening history. It never sends library data
 * to the server: personalization happens locally on the device.
 */
export function personalizeRadio(
  seed: Track,
  candidates: Track[],
  history: Track[],
  favorites: Track[],
): Track[] {
  if (candidates.length < 2 || (!history.length && !favorites.length)) return candidates;

  const favoriteArtists = new Set(favorites.flatMap(artistsOf));
  const favoriteTrackIds = new Set(favorites.map((track) => track.id));
  const historyAffinity = new Map<string, number>();
  history.slice(0, 40).forEach((track, index) => {
    const weight = 1 - index / 40;
    for (const artist of artistsOf(track)) {
      historyAffinity.set(artist, (historyAffinity.get(artist) ?? 0) + weight);
    }
  });

  const recentlyPlayedIds = new Set(history.slice(0, 14).map((track) => track.id));
  const recentArtistCounts = new Map<string, number>();
  history.slice(0, 5).forEach((track) => {
    for (const artist of artistsOf(track)) {
      recentArtistCounts.set(artist, (recentArtistCounts.get(artist) ?? 0) + 1);
    }
  });
  const seedArtists = new Set(artistsOf(seed));

  return candidates
    .map((track, sourceIndex) => {
      const artists = artistsOf(track);
      let score = 24 - sourceIndex * 0.6; // Preserve the upstream radio's relevance.

      for (const artist of artists) {
        if (favoriteArtists.has(artist)) score += 22;
        score += Math.min(12, (historyAffinity.get(artist) ?? 0) * 2.4);
        if (seedArtists.has(artist)) score += 2;
        score -= (recentArtistCounts.get(artist) ?? 0) * 5;
      }

      if (recentlyPlayedIds.has(track.id)) score -= 45;
      if (favoriteTrackIds.has(track.id)) score += 3;

      return { track, sourceIndex, score };
    })
    .sort((a, b) => b.score - a.score || a.sourceIndex - b.sourceIndex)
    .map(({ track }) => track);
}
