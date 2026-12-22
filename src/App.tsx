import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ConfirmHost, Toasts, Skeleton } from './components/ui';
import Home from './pages/Home';
import About from './pages/About';
import Events from './pages/Events';
import EventPage from './pages/EventPage';
import Gallery from './pages/Gallery';
import { Terms, Privacy, Cookies } from './pages/Legal';
import NotFound from './pages/NotFound';
import Vendors from './pages/Vendors';
import News from './pages/News';
import NewsPost from './pages/NewsPost';
import Contact from './pages/Contact';

const Tickets = lazy(() => import('./pages/Tickets'));
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const Account = lazy(() => import('./pages/Account'));
const Profile = lazy(() => import('./pages/Profile'));
const MyTickets = lazy(() => import('./pages/MyTickets'));
const Claim = lazy(() => import('./pages/Claim'));
const Dashboard = lazy(() => import('./pages/dashboard/Dashboard'));
const Scanner = lazy(() => import('./pages/Scanner'));

/** While a page's code arrives: a page-shaped skeleton (title, a line, two panels) instead of a spinner. */
function Loading() {
  return (
    <div className="wrap max-w-3xl py-10 md:py-14 space-y-4 min-h-[60vh]" role="status" aria-label="Loading the page">
      <Skeleton className="h-11 w-2/3 max-w-sm" />
      <Skeleton className="h-5 w-1/2 max-w-xs" />
      <Skeleton className="h-44 mt-6 rounded-[var(--radius-xl)]" />
      <Skeleton className="h-28 rounded-[var(--radius-xl)]" />
    </div>
  );
}

export default function App() {
  const { pathname } = useLocation();
  return (
    <>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/scan" element={<ErrorBoundary resetKey={pathname}><Scanner /></ErrorBoundary>} />
          <Route
            path="*"
            element={
              <Layout>
                <ErrorBoundary resetKey={pathname}>
                <Suspense fallback={<Loading />}>
                  <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/about" element={<About />} />
                    <Route path="/events" element={<Events />} />
                    <Route path="/events/:id" element={<EventPage />} />
                    <Route path="/events/:id/tickets" element={<Tickets />} />
                    <Route path="/cart" element={<Cart />} />
                    <Route path="/checkout" element={<Checkout />} />
                    <Route path="/account" element={<Account />} />
                    <Route path="/profile" element={<Profile />} />
                    <Route path="/tickets" element={<MyTickets />} />
                    <Route path="/claim/:code" element={<Claim />} />
                    <Route path="/dashboard/*" element={<Dashboard />} />
                    <Route path="/gallery" element={<Gallery />} />
                    <Route path="/news" element={<News />} />
                    <Route path="/news/:id" element={<NewsPost />} />
                    <Route path="/contact" element={<Contact />} />
                    <Route path="/vendors" element={<Vendors />} />
                    <Route path="/vendors/applications" element={<Navigate to="/vendors#my-applications" replace />} />
                    <Route path="/terms" element={<Terms />} />
                    <Route path="/privacy" element={<Privacy />} />
                    <Route path="/cookies" element={<Cookies />} />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
                </ErrorBoundary>
              </Layout>
            }
          />
        </Routes>
      </Suspense>
      <Toasts />
      <ConfirmHost />
    </>
  );
}
