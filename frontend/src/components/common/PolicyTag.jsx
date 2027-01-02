import { useEffect, useRef } from 'react';
import { POLICIES } from '../../lib/policies';
import './PolicyTag.css';

export default function PolicyTag({ type, onClose }) {
  const ref = useRef(null);
  const policy = POLICIES[type];

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

    return (
    <dialog ref={ref} className="blind" onClose={onClose}>
      <div className="blind-rod" aria-hidden="true" />
      <div className="blind-sheet">
        <div className="blind-paper">
          <small>DỪNG LẠI MỘT CHÚT NHÉ</small>
          <h2>{policy.title}</h2>
          {policy.sections.map(([heading, text]) => (
            <div key={heading} className="blind-item">
              <h3>{heading}</h3>
              <p>{text}</p>
            </div>
          ))}
          <button type="button" onClick={() => ref.current.close()}>Mình đã nắm được thông tin</button>
        </div>
      </div>
      <div className="blind-roll" aria-hidden="true" />
    </dialog>
  );
}