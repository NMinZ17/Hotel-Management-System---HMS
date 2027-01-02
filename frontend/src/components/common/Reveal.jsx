import { useEffect, useRef, useState } from 'react';
import './Reveal.css';

export default function Reveal({ children, delay = 0 }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || visible) return undefined;

    const checkInitial = () => {
      const rect = element.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight;
      if (rect.top < vh - 20 && rect.bottom > 0) {
        setVisible(true);
      }
    };

    const rafId = requestAnimationFrame(checkInitial);

    if (typeof IntersectionObserver === 'undefined') {
      const id = setTimeout(() => setVisible(true), 0);
      return () => {
        cancelAnimationFrame(rafId);
        clearTimeout(id);
      };
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting || entry.intersectionRatio > 0) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.06, rootMargin: '0px 0px -30px 0px' }
    );

    observer.observe(element);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [visible]);

  return (
    <div
      ref={ref}
      className={`admin-reveal ${visible ? 'visible' : ''}`}
      style={{ '--reveal-delay': `${delay}ms` }}
    >
      {children}
    </div>
  );
}