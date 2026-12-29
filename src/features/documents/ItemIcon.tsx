import { Lightbulb, MessageCircleQuestion, PenTool } from 'lucide-react';
import type { LinkedItem } from '@/domain';
import { cn } from '@/shared/lib/cn';

const LOOK = {
  concept: { Icon: Lightbulb, name: 'Concept' },
  question: { Icon: MessageCircleQuestion, name: 'Question' },
  board: { Icon: PenTool, name: 'Board' },
};

/** Tells concepts from questions and boards where they are in one list. */
export function ItemIcon({
  type,
  className,
}: {
  type: LinkedItem['type'] | 'board';
  className?: string;
}) {
  const { Icon, name } = LOOK[type];
  return <Icon size={14} aria-label={name} className={cn('shrink-0 text-fg-faint', className)} />;
}
