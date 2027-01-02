import { useEffect, useRef } from 'react';
import { SERVICE_MENUS } from '../../lib/serviceMenus';
import './ServiceModal.css';

export default function ServiceModal({ title, category, onClose }) {
  const ref = useRef(null);
  const menu = SERVICE_MENUS[String(category).toUpperCase()];

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog ref={ref} className="svc" onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="svc-body">
        <button type="button" className="svc-close" aria-label="Đóng" onClick={() => ref.current.close()}>×</button>
        <h2>{title}</h2>
        {!menu && <p>Vui lòng liên hệ lễ tân để biết chi tiết.</p>}
        {menu && <p className="svc-note">{menu.note}</p>}
        {menu?.groups.map((group) => (
          <section key={group.title}>
            <h3>{group.title}</h3>
            <ul>
              {group.items.map(([name, price]) => (
                <li key={name}><span>{name}</span>{price && <span>{price} VNĐ</span>}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </dialog>
  );
}