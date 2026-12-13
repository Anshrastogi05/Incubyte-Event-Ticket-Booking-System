import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { BrandLogo } from './BrandLogo';

export function Navbar() {
  const { user, logout } = useAuth();

  return (
    <header className="wf-header">
      <div className="container wf-header-inner">
        <div className="flex flex-wrap items-center gap-6">
          <Link
            to="/"
            aria-label="Incubyte Events home"
            className="inline-flex items-center gap-2.5 text-base font-extrabold tracking-tight text-paper no-underline"
          >
            <BrandLogo size={26} />
            <span>Incubyte Events</span>
          </Link>
          <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <NavLink to="/" end className="wf-nav-link">
              Overview
            </NavLink>
            <NavLink to="/events" className="wf-nav-link">
              Events
            </NavLink>
            {user && (
              <NavLink to="/bookings" className="wf-nav-link">
                My Bookings
              </NavLink>
            )}
            {user?.role === 'ADMIN' && (
              <NavLink to="/admin" className="wf-nav-link">
                Admin
              </NavLink>
            )}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-sm">
          {user ? (
            <>
              <span className="text-paper-2">
                {user.name} ({user.role})
              </span>
              <button type="button" onClick={logout} className="wf-btn wf-btn--header">
                Sign out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className="wf-nav-link">
                Sign in
              </NavLink>
              <Link to="/register" className="wf-btn wf-btn--header">
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
