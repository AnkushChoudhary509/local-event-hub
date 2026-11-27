import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import Home from './pages/Home';
import Explore from './pages/Explore';
import Login from './pages/Login';
import Register from './pages/Register';
import EventForm from './pages/EventForm';
import EventDetail from './pages/EventDetail';
import Saved from './pages/Saved';
import Profile from './pages/Profile';
import MyEvents from './pages/MyEvents';
import Campaigns from './pages/Campaigns';
import OrganizerProfile from './pages/OrganizerProfile';
import AdminDashboard from './pages/AdminDashboard';
import Booking from './pages/Booking';
import MyTickets, { TicketView } from './pages/Tickets';
import EventBookings from './pages/EventBookings';
import { useAuth } from './context/AuthContext';
import { useI18n } from './i18n/I18nContext';
import './App.css';

function Guard({ children, need }) {
  const { user, loading, isAdmin, isStaff } = useAuth();
  const { t } = useI18n();
  if (loading) return <div className="page"><p className="muted">{t('loading')}</p></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (need === 'admin' && !isAdmin) return <Navigate to="/" replace />;
  if (need === 'staff' && !isStaff) return <Navigate to="/" replace />;
  return children;
}

function ScrollTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

export default function App() {
  const { lang } = useI18n();
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  return (
    <>
      <ScrollTop />
      <Navbar />
      <div style={{ minHeight: 'calc(100vh - 66px)' }}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/events/:id" element={<EventDetail />} />
          <Route path="/events/:id/book" element={<Guard><Booking /></Guard>} />
          <Route path="/events/:id/bookings" element={<Guard need="staff"><EventBookings /></Guard>} />
          <Route path="/tickets" element={<Guard><MyTickets /></Guard>} />
          <Route path="/tickets/:id" element={<Guard><TicketView /></Guard>} />
          <Route path="/events/:id/edit" element={<Guard need="staff"><EventForm /></Guard>} />
          <Route path="/organizers/:id" element={<OrganizerProfile />} />
          <Route path="/create" element={<Guard need="staff"><EventForm /></Guard>} />
          <Route path="/my-events" element={<Guard need="staff"><MyEvents /></Guard>} />
          <Route path="/campaigns" element={<Guard need="staff"><Campaigns /></Guard>} />
          <Route path="/admin" element={<Guard need="admin"><AdminDashboard /></Guard>} />
          <Route path="/saved" element={<Guard><Saved /></Guard>} />
          <Route path="/profile" element={<Guard><Profile /></Guard>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
      <Footer />
    </>
  );
}
