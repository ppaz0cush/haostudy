import { Navigate, useLocation, useParams } from 'react-router';
import { routes } from '@/navigation';

/** In Tech and Life: leads from the address of a question, a board or a template to the concept with the same id that it has become. */
export function ConceptOfOldAddress() {
  const [id = ''] = Object.values(useParams());
  const { search, hash } = useLocation();
  return <Navigate to={routes.concept(id) + search + hash} replace />;
}
