import SeatPicker from "@/components/seat-picker";
import { cinema } from "@/venues/cinema";

export default function Page() {
  return <SeatPicker hall={cinema} film="The Ghat Line" />;
}
