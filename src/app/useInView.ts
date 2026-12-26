import { type RefObject, useEffect, useState } from "react";

/** Whether it can be seen in the window. What moves by itself rests while it can't. */
export function useInView(ref: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    if (!ref.current) return;
    const watch = new IntersectionObserver(found => setSeen(found.at(-1)!.isIntersecting));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref]);
  return seen;
}
