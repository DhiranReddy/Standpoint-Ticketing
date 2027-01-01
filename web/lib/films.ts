import type { Listed } from "./api";

const where = (v: { name: string; area: string }) => `${v.name}, ${v.area}`;
/** Letters without their accents. Only Latin ones: elsewhere the marks are the vowels. */
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export const cinemas = (films: Listed[]) => [...new Set(films.flatMap((f) => f.venues.map(where)))].sort();

/** Films on in several cinemas get the space. The many with one showing somewhere get a line each. */
export function split(films: Listed[]) {
  const wide = films.filter((f) => f.venues.length > 1);
  const main = wide.length ? wide : films.slice(0, 6);
  return { main, rest: films.filter((f) => !main.includes(f)) };
}

/** The films a page opens with. A big city has over a hundred, and the browser asks for the rest once the page is up. */
export const opening = (films: Listed[]) => split(films).main.slice(0, 6);

/** The films whose title has every word typed so far, at one cinema or all of them. */
export function narrow(films: Listed[], typed: string, cinema: string): Listed[] {
  const words = plain(typed).split(/\s+/).filter(Boolean);
  return films
    .filter((f) => words.every((w) => plain(`${f.title} ${f.local_title ?? ""}`).includes(w)))
    .map((f) => (cinema ? { ...f, venues: f.venues.filter((v) => where(v) === cinema) } : f))
    .filter((f) => f.venues.length);
}
