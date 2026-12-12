import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export function HomePage() {
  const { user } = useAuth();

  return (
    <div className="space-y-12">
      <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
        <section className="lg:col-span-7 space-y-6">
          <h1>Live events, clear seating.</h1>
          <p className="lead text-ink-2">
            Browse upcoming events, check real-time seat availability, and manage your account.
          </p>

          {user ? (
            <div className="wf-well border-l-4 border-accent space-y-3">
              <p className="text-sm text-ink">
                Signed in as <strong>{user.name}</strong> ({user.email}).
              </p>
              <div className="flex flex-wrap gap-3">
                <Link to="/events" className="wf-btn wf-btn--primary">
                  Open schedule
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Link to="/events" className="wf-btn wf-btn--primary">
                Browse events
              </Link>
              <Link to="/login" className="wf-btn wf-btn--secondary">
                Sign in
              </Link>
              <Link to="/register" className="wf-btn wf-btn--secondary">
                Create account
              </Link>
            </div>
          )}
        </section>

        <aside className="lg:col-span-5">
          <dl className="wf-directory">
            <div className="wf-directory-row">
              <dt className="text-sm font-extrabold text-ink">Upcoming schedule</dt>
              <dd className="text-sm text-ink-2">
                Concerts, conferences, and workshops listed in chronological order.
              </dd>
            </div>
            <div className="wf-directory-row">
              <dt className="text-sm font-extrabold text-ink">Seat inventory</dt>
              <dd className="text-sm text-ink-2">
                Ticket prices and remaining seats shown directly beside every venue.
              </dd>
            </div>
            <div className="wf-directory-row">
              <dt className="text-sm font-extrabold text-ink">Account access</dt>
              <dd className="text-sm text-ink-2">
                Sign in, register a new account, or recover your password from the sign-in screen.
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
