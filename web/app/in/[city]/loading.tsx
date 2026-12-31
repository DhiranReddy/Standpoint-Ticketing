import Waiting from "@/components/waiting";

export default function Loading() {
  return (
    <Waiting say="Seeing what's on…">
      <div className="mt-6 h-12 border-b border-neutral-700" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="grid grid-cols-[7rem_1fr] gap-x-4 border-b border-neutral-800 py-8 md:grid-cols-[15rem_1fr] md:gap-x-10 md:py-12">
          <div className="aspect-2/3 bg-neutral-900" />
          <div>
            <div className="h-8 w-3/4 bg-neutral-800 md:h-12" />
            <div className="mt-3 h-4 w-1/2 bg-neutral-900" />
            <div className="mt-6 flex gap-2"><div className="h-14 w-24 bg-blank/20" /><div className="h-14 w-24 bg-blank/20" /></div>
          </div>
        </div>
      ))}
    </Waiting>
  );
}
