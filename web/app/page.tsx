import SeatPicker, { type Show } from "@/components/seat-picker";
import { cinema } from "@/venues/cinema";

const show: Show = {
  film: "The Salt Coast",
  about: "Kannada, 2D, U/A 13+, 2 hr 14 min",
  when: "Friday 8 January, 7:30 pm",
  hallKannada: "ಕಾವೇರಿ ಟಾಕೀಸ್",
};

export default function Page() {
  return <SeatPicker hall={cinema} show={show} />;
}
