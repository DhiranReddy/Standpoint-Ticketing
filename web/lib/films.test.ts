import { expect, test } from "vitest";
import type { Listed } from "./api";
import { cinemas, narrow, opening, split } from "./films";

const film = (title: string, ...places: string[]) =>
  ({ slug: title, title, local_title: null, language: "Kannada", venues: places.map((name) => ({ name, area: "Town", shows: [{ id: 1 }] })) }) as unknown as Listed;
const names = (films: Listed[]) => films.map((f) => f.title);
const all = [film("Dune: Part Three", "INOX", "PVR"), film("Amélie", "PVR"), film("King", "INOX", "Urvashi"), film("Star", "Urvashi")];

test("films in several cinemas lead, and the rest go in the short list", () => {
  const { main, rest } = split(all);
  expect(names(main)).toEqual(["Dune: Part Three", "King"]);
  expect(names(rest)).toEqual(["Amélie", "Star"]);
});

test("late at night, when every film has one cinema left, some still lead", () => {
  const { main, rest } = split(Array.from({ length: 10 }, (_, i) => film(`${i}`, "PVR")));
  expect([main.length, rest.length]).toEqual([6, 4]);
});

test("searching forgives capitals, accents, punctuation and half-typed words", () => {
  expect(names(narrow(all, "dune part", ""))).toEqual(["Dune: Part Three"]);
  expect(names(narrow(all, " AMEL ", ""))).toEqual(["Amélie"]);
  expect(names(narrow(all, "three dune", ""))).toEqual(["Dune: Part Three"]);
  expect(narrow(all, "zzz", "")).toEqual([]);
  expect(narrow(all, "  ", "")).toHaveLength(4);
});

test("a title in its own script can be searched for", () => {
  expect(names(narrow([{ ...film("Kode", "PVR"), local_title: "ಕೊಡೆ" }], "ಕೊಡೆ", ""))).toEqual(["Kode"]);
});

test("choosing a cinema leaves only its films and its showtimes", () => {
  const got = narrow(all, "", "PVR, Town");
  expect(names(got)).toEqual(["Dune: Part Three", "Amélie"]);
  expect(got[0].venues.map((v) => v.name)).toEqual(["PVR"]);
  expect(cinemas(all)).toEqual(["INOX, Town", "PVR, Town", "Urvashi, Town"]);
});

test("the page opens with the first few films that lead the whole list", () => {
  const many = Array.from({ length: 30 }, (_, i) => film(`${i}`, ...(i % 2 ? ["INOX", "PVR"] : ["PVR"])));
  expect(names(opening(many))).toEqual(names(split(many).main).slice(0, 6));
  // The same films lead when they're all there is, so nothing moves when the rest arrive.
  expect(split(opening(many)).main).toEqual(opening(many));
  expect(names(opening(all))).toEqual(["Dune: Part Three", "King"]);
});
