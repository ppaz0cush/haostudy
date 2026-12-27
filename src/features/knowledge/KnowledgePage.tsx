import { SubpageFrame } from '@/features/subpages';
import { ConceptTable } from './ConceptTable';

/** All concepts, or those on a page that the user has put into Knowledge. */
export function KnowledgePage() {
  return (
    <SubpageFrame scope="concepts">{(subpage) => <ConceptTable subpage={subpage} />}</SubpageFrame>
  );
}
