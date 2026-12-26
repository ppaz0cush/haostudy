import { Lightbulb, MessageCircleQuestion } from 'lucide-react';
import type { LinkedItem } from '@/domain';
import { cn } from '@/shared/lib/cn';

/** Tells concepts from questions where both are in one list. */
export function ItemIcon({ type, className }: { type: LinkedItem['type']; className?: string }) {
  const Icon = type === 'concept' ? Lightbulb : MessageCircleQuestion;
  return (
    <Icon
      size={14}
      aria-label={type === 'concept' ? 'Concept' : 'Question'}
      className={cn('shrink-0 text-fg-faint', className)}
    />
  );
}
