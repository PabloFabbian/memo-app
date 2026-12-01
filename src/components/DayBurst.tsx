import type { CSSProperties } from 'react';

interface Part {
  dx: number;
  dy: number;
  rot: number;
  size: number;
  delay: number;
  round: boolean;
}

const PARTS: Part[] = Array.from({ length: 40 }, (_, i) => {
  const angle = i * 2.399963;
  const reach = 0.3 + (((i * 53) % 100) / 100) * 0.7;
  return {
    dx: Math.round(Math.cos(angle) * reach * 440) / 10,
    dy: Math.round(Math.sin(angle) * reach * 300 - 60) / 10,
    rot: (i * 47) % 360,
    size: 7 + (i % 3) * 3,
    delay: (i % 6) * 25,
    round: i % 3 === 0,
  };
});

export function DayBurst({ colors }: { colors: string[] }) {
  const palette = colors.length > 0 ? colors : ['#2FA866'];
  return (
    <div className="dayburst" aria-hidden="true">
      {PARTS.map((p, i) => (
        <span
          key={i}
          style={
            {
              '--dx': p.dx,
              '--dy': p.dy,
              '--rot': `${p.rot}deg`,
              width: p.size,
              height: p.size,
              background: palette[i % palette.length],
              borderRadius: p.round ? '50%' : 2,
              animationDelay: `${p.delay}ms`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
