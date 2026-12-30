import type { Hall } from "@/lib/venue";

/** A fictional 243-seat hall. Sizes in metres, prices in rupees. */
export const cinema: Hall = {
  id: "kaveri-screen-2",
  name: "Kaveri Talkies, Screen 2",
  screen: { width: 14, height: 5.86, bottom: 1.3 },
  firstRowZ: 6,
  aisle: 1.2,
  sections: [
    { name: "Silver", price: 180, rows: ["A", "B", "C"], blocks: [4, 11, 4], seatWidth: 0.58, pitch: 1.15, rise: 0.16 },
    { name: "Gold", price: 280, rows: ["D", "E", "F", "G", "H", "J", "K"], blocks: [5, 12, 5], seatWidth: 0.58, pitch: 1.2, rise: 0.36 },
    { name: "Recliner", price: 520, rows: ["L", "M"], blocks: [3, 10, 3], seatWidth: 0.8, pitch: 1.9, rise: 0.5 },
  ],
};
