import Waiting from "@/components/waiting";

export default function Loading() {
  return (
    <Waiting say="Where are you watching?">
      <div className="mt-14 grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <div key={i} className={`h-36 bg-board/30 md:h-43 ${i === 0 ? "col-span-2" : ""}`} />)}
      </div>
    </Waiting>
  );
}
