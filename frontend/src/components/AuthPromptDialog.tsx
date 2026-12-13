import { useEffect } from 'react';
import { Link } from 'react-router-dom';

interface AuthPromptDialogProps {
  open: boolean;
  eventName?: string;
  onClose: () => void;
}

export function AuthPromptDialog({ open, eventName, onClose }: AuthPromptDialogProps) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-dialog-title"
        className="wf-panel w-full max-w-md space-y-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="space-y-2">
          <h2 id="auth-dialog-title" className="text-xl font-extrabold text-ink">
            Sign in or register
          </h2>
          <p className="text-sm text-ink-2">
            {eventName
              ? `Sign in to your account or register to reserve seats for ${eventName}.`
              : 'Sign in to your account or register to complete your booking.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link to="/login" className="wf-btn wf-btn--primary">
            Sign in
          </Link>
          <Link to="/register" className="wf-btn wf-btn--secondary">
            Register
          </Link>
          <button type="button" onClick={onClose} className="wf-btn wf-btn--secondary">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
