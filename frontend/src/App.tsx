import { Link, Route, Routes } from 'react-router-dom';
import { BrandLogo } from './components/BrandLogo';
import { Navbar } from './components/Navbar';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { EventsPage } from './pages/EventsPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';

export function App() {
  return (
    <div className="wf-shell">
      <Navbar />
      <main className="container py-10">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/bookings" element={<MyBookingsPage />} />
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route
            path="*"
            element={
              <section className="wf-panel max-w-lg">
                <h1>Route not found</h1>
                <p className="mt-2 text-sm text-muted">
                  Choose Overview or Events from the top bar to continue.
                </p>
              </section>
            }
          />
        </Routes>
      </main>
      <footer className="wf-footer">
        <div className="container flex flex-wrap items-center justify-between gap-4">
          <span className="inline-flex items-center gap-2 text-ink font-medium">
            <BrandLogo size={20} />
            <span>Incubyte Event Ticket Booking System</span>
          </span>
          <div className="flex items-center gap-4">
            <Link to="/events" className="hover:text-ink">
              Events
            </Link>
            <Link to="/login" className="hover:text-ink">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-ink">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
