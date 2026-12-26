import { Info, Lightbulb, OctagonAlert, Pin, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { CalloutKind, ColorName } from '@/domain';

interface CalloutLook {
  label: string;
  /** What it is for, so that everybody chooses the same one for the same thing. */
  meaning: string;
  icon: LucideIcon;
  tone: ColorName;
  /** How others call it, for the search in the "/" menu and for text that comes from elsewhere. */
  otherNames: readonly string[];
}

export const CALLOUT_LOOK: Readonly<Record<CalloutKind, CalloutLook>> = {
  note: {
    label: 'Note',
    meaning: 'Good to know',
    icon: Info,
    tone: 'blue',
    otherNames: ['info', 'information', 'fyi', 'remark'],
  },
  tip: {
    label: 'Tip',
    meaning: 'A hint that helps',
    icon: Lightbulb,
    tone: 'green',
    otherNames: ['hint', 'idea', 'advice', 'success', 'best practice'],
  },
  important: {
    label: 'Important',
    meaning: 'Keep it in mind',
    icon: Pin,
    tone: 'purple',
    otherNames: ['key', 'remember', 'takeaway', 'pin'],
  },
  warning: {
    label: 'Warning',
    meaning: 'Easy to get wrong',
    icon: TriangleAlert,
    tone: 'amber',
    otherNames: ['attention', 'careful', 'pitfall', 'trap'],
  },
  caution: {
    label: 'Caution',
    meaning: 'Better not',
    icon: OctagonAlert,
    tone: 'red',
    otherNames: ['danger', 'error', 'mistake', 'avoid', 'stop'],
  },
};
