import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router';
import { IconButton } from '@/shared/ui/Button';

/** Goes back in the history. A page opened in a new tab has none and goes to `fallback`. */
export function BackButton({ fallback }: { fallback: string }) {
  const navigate = useNavigate();
  return (
    <IconButton
      icon={ArrowLeft}
      label="Back"
      onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(fallback))}
    />
  );
}
