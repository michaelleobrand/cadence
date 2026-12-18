import { Link } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { ArtImg } from '../components/ui';

export function NotFound() {
  return (
    <div className="page paper">
      <PageHeader title="Off the record" />
      <div className="lost">
        <ArtImg name="records/collected-record" className="lost-record" sizes="8rem" />
        <div className="lost-text">
          <p>This page isn’t in the collection. The link may be old or mistyped.</p>
          <Link className="btn btn-primary" to="/">Back home</Link>
        </div>
      </div>
    </div>
  );
}
