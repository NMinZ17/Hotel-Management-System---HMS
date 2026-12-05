
import React from 'react';
import { createRoot } from 'react-dom/client';
import AdminApp from './pages/Admin/AdminPages.jsx';

function AdminPreview() {
  return <AdminApp />;
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AdminPreview />
  </React.StrictMode>
);
