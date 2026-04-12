"use client";

import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export default function AnimatedCounter({ target, suffix = "" }: { target: number, suffix?: string }) {
  const counterRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    
    const counter = counterRef.current;
    if (!counter) return;

    const isFloat = target % 1 !== 0;

    ScrollTrigger.create({
      trigger: counter,
      start: "top 85%",
      onEnter: () => {
        gsap.to(counter, {
          innerHTML: target,
          duration: 2.5,
          ease: "power2.out",
          snap: { innerHTML: isFloat ? 0.1 : 1 },
          onUpdate: function () {
            if (counter) {
              const val = Number(this.targets()[0].innerHTML);
              counter.innerHTML = isFloat ? val.toFixed(1) + suffix : Math.floor(val) + suffix;
            }
          },
        });
      },
      once: true,
    });
  }, [target, suffix]);

  return <span ref={counterRef} className="font-variant-numeric: tabular-nums">0</span>;
}
