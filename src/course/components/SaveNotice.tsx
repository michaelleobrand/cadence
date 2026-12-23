// Says so when progress is at risk. A student should never find out later.
import { useCourseState } from '../state/CourseProvider';

export function SaveNotice() {
  const { notice, dismiss } = useCourseState();
  if (notice.unsaved) return <p className="save-notice" role="status">This browser is not letting Cadence save, so progress will be lost when you close the page. Private browsing or full storage are the usual reasons.</p>;
  if (!notice.broken && !notice.dropped) return null;
  return (
    <p className="save-notice" role="status">
      {notice.broken ? 'Your saved progress on this device was damaged and could not be opened. A copy has been put aside, and nothing has been deleted.' : `${notice.dropped === 1 ? 'One saved answer was' : `${notice.dropped} saved answers were`} damaged and left out. Everything else is here.`}
      {' '}<button type="button" className="link-quiet" onClick={dismiss}>OK</button>
    </p>
  );
}
