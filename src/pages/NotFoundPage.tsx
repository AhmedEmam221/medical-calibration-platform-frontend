import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { useAuth } from '../app/auth';
import { Card, LinkButton } from '../components/ui';

export function NotFoundPage() {
  const { user } = useAuth();
  const home = user ? (user.role === 'customer' ? '/app' : '/admin') : '/admin/login';
  return (
    <div className="page page--narrow">
      <Card className="not-found">
        <span className="state__icon" aria-hidden="true">
          <Compass size={24} />
        </span>
        <h1>Page not found</h1>
        <p className="muted">
          The page you were looking for does not exist, or you may not have access to it. Use the navigation to return
          to a section available to your role.
        </p>
        <div className="form-actions">
          <LinkButton to={home}>Go to my home page</LinkButton>
          {!user ? (
            <Link to="/login" className="btn btn--ghost btn--md">
              <span>Customer sign in</span>
            </Link>
          ) : null}
        </div>
      </Card>
    </div>
  );
}
