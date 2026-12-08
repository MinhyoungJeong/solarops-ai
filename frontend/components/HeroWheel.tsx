"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n";

const slices = [
  {
    label: "home.wheel.thermal",
    image:
      "https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "home.wheel.energy",
    image:
      "https://images.unsplash.com/photo-1508514177221-188b1cf16e9d?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "home.wheel.plan",
    image:
      "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "home.wheel.anomaly",
    image:
      "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "home.wheel.assistant",
    image:
      "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "home.wheel.fleet",
    image:
      "https://images.unsplash.com/photo-1466611653911-95081537e5b7?auto=format&fit=crop&w=800&q=80",
  },
];

export function HeroWheel() {
  const { t } = useI18n();
  const sliceAngle = 360 / slices.length;
  const [active, setActive] = useState<number | null>(null);

  return (
    <div
      className="relative mx-auto aspect-square w-full max-w-[540px]"
      onMouseLeave={() => setActive(null)}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-full shadow-[0_18px_46px_rgba(16,34,61,0.18)]"
      />
      <div
        className={`hero-wheel-spin absolute inset-0 max-xl:[contain:paint] ${active !== null ? "is-paused" : ""}`}
      >
        <div className="absolute inset-0 overflow-hidden rounded-full border border-black/[0.06] bg-card">
          {slices.map((slice, index) => {
            const start = index * sliceAngle;
            const end = start + sliceAngle;
            const hovered = active === index;
            const dimmed = active !== null && !hovered;
            return (
              <div
                key={slice.label}
                className={`absolute inset-0 cursor-pointer bg-cover bg-center transition-[filter] duration-300 ${
                  hovered ? "brightness-110" : dimmed ? "brightness-75" : ""
                }`}
                style={{
                  backgroundImage: `url(${slice.image})`,
                  clipPath: `polygon(50% 50%, ${wedgePoint(start)}, ${wedgePoint((start + end) / 2)}, ${wedgePoint(end)})`,
                }}
                onMouseEnter={() => setActive(index)}
              />
            );
          })}
          <div className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06)]" />
        </div>
        {slices.map((slice, index) => {
          const angle = index * sliceAngle + sliceAngle / 2;
          const labelPoint = orbitPoint(angle, 44);
          const markerPoint = orbitPoint(angle, 39);
          const hovered = active === index;
          const dimmed = active !== null && !hovered;

          return (
            <div key={`${slice.label}-label`}>
              <span
                aria-hidden
                className={`absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber ring-2 ring-white max-xl:invisible xl:block ${
                  dimmed ? "opacity-50" : ""
                }`}
                style={{ left: `${markerPoint.x}%`, top: `${markerPoint.y}%` }}
              />
              <div
                className={`absolute max-xl:invisible xl:block ${dimmed ? "opacity-70" : ""}`}
                style={{
                  left: `${labelPoint.x}%`,
                  top: `${labelPoint.y}%`,
                  transform: "translate(-50%, -50%)",
                }}
                onMouseEnter={() => setActive(index)}
              >
                <div className="hero-wheel-counter">
                  <div
                    className={`cursor-pointer whitespace-nowrap rounded-full bg-charcoal px-3 py-1.5 text-[11px] text-white transition duration-300 ${
                      hovered ? "scale-105 shadow-[0_8px_18px_rgba(16,34,61,0.28)]" : ""
                    }`}
                  >
                    {t(slice.label)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="pointer-events-none absolute inset-[20%] z-10 grid place-items-center rounded-full bg-[#f7f7f5]">
        <p className="text-center text-sm font-bold tracking-tight text-ink sm:text-base">
          SolarOps<span className="text-amber">AI</span>
        </p>
      </div>
    </div>
  );
}

function orbitPoint(angle: number, radius: number) {
  const radians = ((angle - 90) * Math.PI) / 180;
  return {
    x: 50 + radius * Math.cos(radians),
    y: 50 + radius * Math.sin(radians),
  };
}

function wedgePoint(angle: number) {
  const point = orbitPoint(angle, 80);
  return `${point.x}% ${point.y}%`;
}
