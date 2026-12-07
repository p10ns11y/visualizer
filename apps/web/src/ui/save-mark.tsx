import { animateIn, animateOut } from "@ui-sdk/core";
import { useEffect, useRef, useState } from "react";

const hold = 1400;

export function SaveMark({ stamp }: { stamp: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (stamp === 0 || el === null) return;
    setShown(true);
    const stopIn = animateIn(el);
    let stopOut = () => {};
    const timer = window.setTimeout(() => {
      stopIn();
      stopOut = animateOut(el, () => setShown(false));
    }, hold);
    return () => {
      window.clearTimeout(timer);
      stopIn();
      stopOut();
    };
  }, [stamp]);

  return (
    <span className="save-mark" data-slot="save-mark" data-shown={shown ? "true" : "false"} role="status" ref={ref}>
      {shown ? "Saved" : ""}
    </span>
  );
}
