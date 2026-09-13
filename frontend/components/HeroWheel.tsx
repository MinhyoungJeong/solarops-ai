const slices = [
  {
    label: "Thermal detection",
    image:
      "https://images.unsplash.com/photo-1509391366360-2e959784a276?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "Energy simulation",
    image:
      "https://images.unsplash.com/photo-1508514177221-188b1cf16e9d?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "Maintenance plan",
    image:
      "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "Unknown anomalies",
    image:
      "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "Agent assist",
    image:
      "https://images.unsplash.com/photo-1485827404703-89b55fcc595e?auto=format&fit=crop&w=800&q=80",
  },
  {
    label: "Fleet health",
    image:
      "https://images.unsplash.com/photo-1466611653911-95081537e5b7?auto=format&fit=crop&w=800&q=80",
  },
];

export function HeroWheel() {
  const sliceAngle = 360 / slices.length;

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[540px]">
      <div className="absolute inset-0 overflow-hidden rounded-full border border-black/[0.06] bg-card">
        {slices.map((slice, index) => {
          const start = index * sliceAngle;
          const end = start + sliceAngle;
          return (
            <div
              key={slice.label}
              className="absolute inset-0 bg-cover bg-center"
              style={{
                backgroundImage: `url(${slice.image})`,
                clipPath: `polygon(50% 50%, ${wedgePoint(start)}, ${wedgePoint((start + end) / 2)}, ${wedgePoint(end)})`,
              }}
            />
          );
        })}
        <div className="absolute inset-0 rounded-full shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06)]" />
      </div>
      <div className="absolute inset-[20%] grid place-items-center rounded-full bg-[#f7f7f5]">
        <p className="text-center text-xs font-medium tracking-[0.22em] text-ink sm:text-sm">
          SolarOps-ai
        </p>
      </div>
      {slices.map((slice, index) => {
        const angle = index * sliceAngle + sliceAngle / 2;
        const radius = 47;
        const x = 50 + radius * Math.cos(((angle - 90) * Math.PI) / 180);
        const y = 50 + radius * Math.sin(((angle - 90) * Math.PI) / 180);

        return (
          <div
            key={`${slice.label}-label`}
            className="absolute hidden -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-charcoal px-3 py-1.5 text-[11px] text-white xl:block"
            style={{ left: `${x}%`, top: `${y}%` }}
          >
            <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-amber" />
            {slice.label}
          </div>
        );
      })}
    </div>
  );
}

function wedgePoint(angle: number) {
  const x = 50 + 80 * Math.cos(((angle - 90) * Math.PI) / 180);
  const y = 50 + 80 * Math.sin(((angle - 90) * Math.PI) / 180);
  return `${x}% ${y}%`;
}
