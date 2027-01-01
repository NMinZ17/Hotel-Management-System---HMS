import { useEffect, useState } from 'react';
import './ClickEffect.css';

const PARTICLE_COUNT = 24;

export default function ClickEffect() {
  const [bursts, setBursts] = useState([]);

  useEffect(() => {
    const handleClick = (e) => {
      const id = Date.now() + Math.random();
      const particles = Array.from({ length: PARTICLE_COUNT }, (_, i) => {
        const angle = (i / PARTICLE_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
        const distance = 20 + Math.random() * 48;
        return {
          key: `${id}-${i}`,
          tx: `${Math.cos(angle) * distance}px`,
          ty: `${Math.sin(angle) * distance}px`,
          size: `${2 + Math.random() * 5}px`,
        };
      });

      setBursts((prev) => [...prev, { id, x: e.clientX, y: e.clientY, particles }]);

      setTimeout(() => {
        setBursts((prev) => prev.filter((b) => b.id !== id));
      }, 700);
    };

    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, []);

  return (
    <div className="click-effect-layer" aria-hidden="true">
      {bursts.map((burst) =>
        burst.particles.map((p) => (
          <span
            key={p.key}
            className="click-sparkle"
            style={{
              left: burst.x,
              top: burst.y,
              width: p.size,
              height: p.size,
              '--tx': p.tx,
              '--ty': p.ty,
            }}
          />
        ))
      )}
    </div>
  );
}