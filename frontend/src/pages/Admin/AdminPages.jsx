import { useEffect, useState } from 'react';
import AdminLayout, { AdminDashboard } from './AdminLayout.jsx';
import './AdminPages.css';

import RoomsPage from './views/RoomsPage.jsx';
import RoomTypesPage from './views/RoomTypesPage.jsx';
import AmenitiesPage from './views/AmenitiesPage.jsx';
import BookingsPage from './views/BookingsPage.jsx';
import HousekeepingPage from './views/HousekeepingPage.jsx';
import ReviewsPage from './views/ReviewsPage.jsx';
import ReportsPage from './views/ReportsPage.jsx';

/* id trùng với menuItems trong AdminLayout.jsx (chỉ hiển thị các mục Mức A) */
export const ADMIN_PAGES = {
  dashboard: AdminDashboard,
  rooms: RoomsPage,
  'room-types': RoomTypesPage,
  amenities: AmenitiesPage,
  bookings: BookingsPage,
  housekeeping: HousekeepingPage,
  reviews: ReviewsPage,
  reports: ReportsPage,
};

export default function AdminApp() {
  const pathSegment = window.location.pathname.replace(/^\/admin\/?/i, '').split('/')[0];
  const [page, setPage] = useState(ADMIN_PAGES[pathSegment] ? pathSegment : 'dashboard');
  const Page = ADMIN_PAGES[page] ?? AdminDashboard;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);

  return (
    <AdminLayout activePage={page} onNavigate={setPage}>
      <Page onNavigate={setPage} />
    </AdminLayout>
  );
}