import Waiting from "@/components/waiting";

export default function Loading() {
  return <Waiting say="Finding your tickets…"><div className="mt-10 h-[26rem] w-full max-w-72 bg-blank/20" /></Waiting>;
}
