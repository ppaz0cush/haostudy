import { FileQuestion } from 'lucide-react';
import { TrashLink } from '@/features/history';
import { EmptyState } from '@/shared/ui/feedback';

export const NoConcept = () => (
  <EmptyState
    icon={FileQuestion}
    title="This concept does not exist any more"
    description="It was deleted, or the link belongs to different data."
    action={<TrashLink />}
  />
);
