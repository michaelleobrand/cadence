import { Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';

export function NotFound() {
  return (
    <div className="page paper">
      <PageHeader title="Off the record" />
      <p className="placeholder-note">This page doesn’t exist in the prototype. <Link to="/">Go home</Link>.</p>
    </div>
  );
}
