import { ChevronDown, ChevronUp, Equal } from 'lucide-react';
import type { ConceptStatus, Priority } from '@/domain';
import { Tag } from '@/shared/ui/Tag';
import { choiceOf, STATUS_CHOICES } from './labels';

export function StatusBadge({ status }: { status: ConceptStatus }) {
  const { label, tone } = choiceOf(STATUS_CHOICES, status);
  return <Tag tone={tone ?? 'gray'}>{label}</Tag>;
}

const PRIORITY_ICONS = { high: ChevronUp, medium: Equal, low: ChevronDown } as const;
const PRIORITY_TONES = { high: 'red', medium: 'amber', low: 'gray' } as const;

export function PriorityBadge({ priority }: { priority: Priority }) {
  const Icon = PRIORITY_ICONS[priority];
  return (
    <span
      data-tone={PRIORITY_TONES[priority]}
      className="inline-flex items-center gap-1 capitalize"
    >
      <Icon size={14} strokeWidth={2.5} aria-hidden className="text-tone-solid" />
      {priority}
    </span>
  );
}
