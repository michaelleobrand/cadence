import { useParams } from 'react-router-dom';
import { TrackPlayer } from './pages/TrackPlayer';

/** A fresh player per track, so moving to the next track starts cleanly. */
export function TrackRoute() {
  const { trackId } = useParams();
  return <TrackPlayer key={trackId} />;
}
