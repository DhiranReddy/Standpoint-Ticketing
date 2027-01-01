import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, test, vi } from "vitest";
import * as stadium from "@/lib/stadium";
import { STADIUMS } from "@/venues/stadiums";
import SeatPicker from "./seat-picker";

vi.mock("@/lib/stadium", { spy: true });

test("the server sends a ground's title without building its seats", () => {
  const page = createElement(SeatPicker, {
    house: { stadium: Object.values(STADIUMS)[0], start: "2027-01-02T14:00:00Z" },
    show: { id: 1, film: "Chennai v Mumbai", media: "", stills: [], trailer: null, about: "Cricket", when: "Saturday", venueLocal: null, lang: "ta", model: null, back: "/in/chennai", city: "Chennai", presold: true },
    status: { taken: [], order: null } as never,
    asked: [],
  });
  const html = renderToString(createElement(AppRouterContext.Provider, { value: {} as never }, page));
  expect(html).toContain("Chennai v Mumbai");
  expect(html).toContain("All shows in");
  expect(stadium.buildStadium).not.toHaveBeenCalled();
});
