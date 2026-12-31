import { useEffect } from 'react';
import { Navigate, useParams } from 'react-router';
import { routes } from '@/navigation';
import { showConceptsWith } from './concept-table';

/** The address of a tag in the Wiki, which has no page of its own: everything that has it. */
export function WikiTag() {
  const { topicId = '' } = useParams();
  useEffect(() => showConceptsWith(topicId), [topicId]);
  return <Navigate to={routes.knowledge} replace />;
}
