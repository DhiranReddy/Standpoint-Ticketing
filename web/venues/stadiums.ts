import type { Colour, Stadium } from "@/lib/stadium";
import bengaluruCricket from "./bengaluru-cricket.json";
import hyderabadCricket from "./hyderabad-cricket.json";
import chennaiCricket from "./chennai-cricket.json";
import mumbaiCricket from "./mumbai-cricket.json";
import delhiCricket from "./delhi-cricket.json";
import kolkataCricket from "./kolkata-cricket.json";
import kochiCricket from "./kochi-cricket.json";
import bengaluruFootball from "./bengaluru-football.json";
import hyderabadFootball from "./hyderabad-football.json";
import chennaiFootball from "./chennai-football.json";
import mumbaiFootball from "./mumbai-football.json";
import delhiFootball from "./delhi-football.json";
import delhiRacing from "./delhi-racing.json";
import kolkataFootball from "./kolkata-football.json";
import kochiFootball from "./kochi-football.json";

/** Seat plastic. */
export const SEAT_COLOURS: Record<Colour, string> = {
  yellow: "#e09a1c", red: "#a02a2f", blue: "#2f5795", orange: "#d4512a", green: "#23805a", mint: "#7cc7b0", cream: "#d9c8a0", grey: "#8b918d", sky: "#4a93cc", navy: "#26365a",
};
/** Ticket paper nearest to the seats. All three are light enough for dark ink. */
export const SEAT_PAPER: Record<Colour, string> = {
  yellow: "bg-gold", red: "bg-recliner", blue: "bg-silver", orange: "bg-recliner", green: "bg-silver", mint: "bg-silver", cream: "bg-gold", grey: "bg-silver", sky: "bg-silver", navy: "bg-silver",
};

/** Real grounds. Sources and estimates are in docs/grounds.md. All but the first are written by tools/grounds.py. */
export const STADIUMS = Object.fromEntries([bengaluruCricket, hyderabadCricket, chennaiCricket, mumbaiCricket, delhiCricket, kolkataCricket, kochiCricket, bengaluruFootball, hyderabadFootball, chennaiFootball, mumbaiFootball, delhiFootball, delhiRacing, kolkataFootball, kochiFootball].map((s) => [s.id, s as unknown as Stadium]));
