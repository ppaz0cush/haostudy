import { Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router';
import { routes } from '@/navigation';
import { Button } from '@/shared/ui/Button';

/** Offered where something is missing that the user has expected. */
export function TrashLink() {
  const navigate = useNavigate();
  return (
    <Button icon={Trash2} onClick={() => void navigate(routes.trash)}>
      Look in the trash
    </Button>
  );
}
