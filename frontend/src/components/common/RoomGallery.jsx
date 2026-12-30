import { useState } from 'react';

export default function RoomGallery({ images, alt }) {
  const [i, setI] = useState(0);
  const go = (step) => setI((n) => (n + step + images.length) % images.length);

  return (
    <div className="g-gallery">
      <img src={images[i]} alt={`${alt}, ảnh ${i + 1}`} />
      {images.length > 1 && (
        <>
          <button type="button" className="g-prev" aria-label="Ảnh trước" onClick={() => go(-1)}>‹</button>
          <button type="button" className="g-next" aria-label="Ảnh sau" onClick={() => go(1)}>›</button>
          <span>{i + 1}/{images.length}</span>
        </>
      )}
    </div>
  );
}