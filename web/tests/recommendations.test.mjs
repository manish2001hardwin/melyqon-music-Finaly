import test from "node:test";
import assert from "node:assert/strict";
import { personalizeRadio } from "../src/player/recommendations.ts";

const track = (id, artist) => ({
  id,
  title: `Track ${id}`,
  artist,
  duration: 180,
  thumb: "",
  art: "",
  kind: "song",
});

test("keeps YouTube Music order when there is no listening profile", () => {
  const seed = track("seed", "Seed Artist");
  const candidates = [track("a", "Artist A"), track("b", "Artist B"), track("c", "Artist C")];
  assert.deepEqual(personalizeRadio(seed, candidates, [], []), candidates);
});

test("promotes artists the listener has favorited", () => {
  const seed = track("seed", "Seed Artist");
  const candidates = [track("a", "Unfamiliar Artist"), track("b", "Favorite Artist")];
  const result = personalizeRadio(seed, candidates, [], [track("fav", "Favorite Artist")]);
  assert.equal(result[0].id, "b");
});


test("promotes artists that appear repeatedly in listening history", () => {
  const seed = track("seed", "Seed Artist");
  const candidates = [track("a", "Unfamiliar Artist"), track("b", "Known Artist")];
  const history = [
    track("r1", "Recent One"), track("r2", "Recent Two"), track("r3", "Recent Three"),
    track("r4", "Recent Four"), track("r5", "Recent Five"),
    track("h1", "Known Artist"), track("h2", "Known Artist"), track("h3", "Known Artist"),
  ];
  const result = personalizeRadio(seed, candidates, history, []);
  assert.equal(result[0].id, "b");
});

test("avoids recently played tracks and reduces immediate artist repetition", () => {
  const seed = track("seed", "Seed Artist");
  const candidates = [track("repeat", "Recent Artist"), track("fresh", "Fresh Artist")];
  const history = [track("repeat", "Recent Artist"), track("old", "Another Artist")];
  const result = personalizeRadio(seed, candidates, history, []);
  assert.equal(result[0].id, "fresh");
});

test("does not mutate the input candidates", () => {
  const seed = track("seed", "Seed Artist");
  const candidates = [track("a", "Artist A"), track("b", "Artist B")];
  const before = candidates.slice();
  personalizeRadio(seed, candidates, [track("h", "Artist B")], []);
  assert.deepEqual(candidates, before);
});


test("matches artist names across accents and featuring credits", () => {
  const seed = track("seed", "Seed Artist");
  const candidates = [track("a", "Other Artist"), track("b", "Beyoncé")];
  const favorites = [track("fav", "Beyonce feat. Guest Artist")];
  const result = personalizeRadio(seed, candidates, [], favorites);
  assert.equal(result[0].id, "b");
});
