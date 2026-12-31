import { expect, test } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { summary } from "./search";

const paths = sitemap().map((p) => p.url.replace("http://localhost:3000", ""));

test("the sitemap has every city's films and grounds, and the circuit only where it is", () => {
  for (const path of ["/", "/privacy", "/in/kochi", "/in/kochi?kind=cricket", "/in/bengaluru?kind=football", "/in/delhi?kind=racing"]) expect(paths).toContain(path);
  expect(paths.filter((p) => p.includes("racing"))).toHaveLength(1);
  expect(paths).toHaveLength(2 + 7 * 3 + 1);
});

test("invented fixtures, tickets and the many versions of a list stay out", () => {
  expect(paths.some((p) => /show|tickets|door|day=/.test(p))).toBe(false);
  expect(robots().rules).toMatchObject({ disallow: expect.arrayContaining(["/api/", "/door/", "/*day=", "/*language="]) });
  expect(robots().sitemap).toBe("http://localhost:3000/sitemap.xml");
});

test("each list describes itself, says it's a demo, and names one address", () => {
  const cricket = summary("Kochi", "kochi", "cricket", "Jawaharlal Nehru Stadium");
  expect(cricket.title).toBe("Cricket in Kochi");
  expect(cricket.description).toMatch(/Jawaharlal Nehru Stadium.*demo/);
  expect(cricket.alternates.canonical).toBe("/in/kochi?kind=cricket");
  const films = summary("Kochi", "kochi", "movie");
  expect(films.title).toBe("Films in Kochi");
  expect(films.alternates.canonical).toBe("/in/kochi");
  for (const s of [cricket, films]) expect(s.description.length).toBeLessThan(165);
});
