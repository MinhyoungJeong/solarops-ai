import type { DayPeriod } from "@/lib/solar";
import type { WeatherCondition } from "@/lib/weather-types";

const STROKE = 1.6;

function palette(surface: "light" | "dark") {
  if (surface === "dark") {
    return {
      gold: "#F6C453",
      gray: "#E5E7EB",
      rain: "#7DD3FC",
      snow: "#E0F2FE",
      neutral: "#E5E7EB",
    };
  }
  return {
    gold: "#C4922A",
    gray: "#6B7280",
    rain: "#2563EB",
    snow: "#0284C7",
    neutral: "#6B7280",
  };
}

function SunMark({ color, x, y, scale }: { color: string; x: number; y: number; scale: number }) {
  return (
    <g stroke={color} strokeWidth={STROKE} vectorEffect="non-scaling-stroke" transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.1 5.1l1.6 1.6M17.3 17.3l1.6 1.6M18.9 5.1l-1.6 1.6M6.7 17.3l-1.6 1.6" />
    </g>
  );
}

function MoonMark({ color, x, y, scale }: { color: string; x: number; y: number; scale: number }) {
  return (
    <g stroke={color} strokeWidth={STROKE} vectorEffect="non-scaling-stroke" transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M15.6 4.2A7.2 7.2 0 1 0 18.4 18 5.8 5.8 0 0 1 15.6 4.2z" />
    </g>
  );
}

function CloudMark({ color, x, y, scale }: { color: string; x: number; y: number; scale: number }) {
  return (
    <g stroke={color} strokeWidth={STROKE} vectorEffect="non-scaling-stroke" transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M7.2 17.2h8.8a3.4 3.4 0 0 0 .3-6.8 4.4 4.4 0 0 0-8.4-1.3 3.2 3.2 0 0 0-.7 8.1z" />
    </g>
  );
}

export function WeatherIcon({
  condition,
  period,
  size,
  surface,
}: {
  condition: WeatherCondition;
  period: DayPeriod;
  size: number;
  surface: "light" | "dark";
}) {
  const night = period === "NIGHT";
  const colors = palette(surface);
  const sky = night ? (
    <MoonMark color={colors.gold} x={0} y={0} scale={1} />
  ) : (
    <SunMark color={colors.gold} x={0} y={0} scale={1} />
  );

  let body = sky;
  if (condition === "PARTLY_CLOUDY") {
    body = (
      <>
        {night ? (
          <MoonMark color={colors.gold} x={7} y={-1} scale={0.62} />
        ) : (
          <SunMark color={colors.gold} x={7} y={-1} scale={0.62} />
        )}
        <CloudMark color={colors.gray} x={-1} y={3.5} scale={0.9} />
      </>
    );
  } else if (condition === "CLOUDY") {
    body = <CloudMark color={colors.gray} x={0} y={1} scale={1} />;
  } else if (condition === "RAIN") {
    body = (
      <>
        <CloudMark color={colors.rain} x={0} y={-1.5} scale={0.92} />
        <g stroke={colors.rain} strokeWidth={STROKE}>
          <path d="M8.2 16.4 7.2 19.2M12 16.4l-1 2.8M15.8 16.4l-1 2.8" />
        </g>
      </>
    );
  } else if (condition === "SNOW") {
    body = (
      <>
        <CloudMark color={colors.snow} x={0} y={-1.5} scale={0.92} />
        <g stroke={colors.snow} strokeWidth={STROKE}>
          <path d="M8 16.6v2.6M6.7 17.9h2.6M12 16.6v2.6M10.7 17.9h2.6M16 16.6v2.6M14.7 17.9h2.6" />
        </g>
      </>
    );
  } else if (condition === "UNKNOWN") {
    body = (
      <g stroke={colors.neutral} strokeWidth={STROKE}>
        <circle cx="12" cy="12" r="8" />
        <path d="M9.3 9.6a2.7 2.7 0 1 1 3.5 2.6c-.8.4-1.3 1-1.3 1.9" />
        <path d="M11.5 16.8h.01" strokeWidth="2.4" />
      </g>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      {body}
    </svg>
  );
}
