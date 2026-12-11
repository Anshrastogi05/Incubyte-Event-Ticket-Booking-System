import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export function HomePage() {
  const { user } = useAuth();

  return (
    <section className="mx-auto max-w-4xl px-4 py-12">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 shadow-xl">
        <span className="inline-block rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
          Phase 1 Foundation
        </span>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-white">
          Incubyte Event Ticket Booking System
        </h1>
        <p className="mt-3 text-slate-300">
          Modular monolithic foundation with PostgreSQL + Drizzle ORM schema, JWT authentication,
          role-based authorization, and Event Management APIs.
        </p>

        {user ? (
          <div className="mt-6 rounded-lg border border-emerald-800/60 bg-emerald-950/30 p-4 text-sm text-emerald-200">
            Signed in as <strong>{user.name}</strong> ({user.email}) &mdash; Role:{' '}
            <strong>{user.role}</strong>.
          </div>
        ) : (
          <div className="mt-6 flex gap-3">
            <Link
              to="/login"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
            >
              Sign In
            </Link>
            <Link
              to="/register"
              className="rounded-lg border border-slate-700 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800"
            >
              Create Account
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
