import {
  CircleDot,
  File,
  Frame,
  FileText,
  Folder,
  Gauge,
  Hash,
  LayoutTemplate,
  Lightbulb,
  MapPin,
  MessageCircleQuestion,
  Paperclip,
  PenTool,
  Settings,
  SlidersHorizontal,
  Spline,
  Table2,
  Timer,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import { ACTIVITY_TYPES, type ActivityType, type AiJob } from '@/contract';
import { NOUNS, sayAll } from '@/features/history';
import { plural } from '@/shared/lib/format';

interface Kind {
  icon: LucideIcon;
  /** One, and more of them. */
  nouns: readonly [string, string];
}

export const KINDS: Record<ActivityType, Kind> = {
  concept: { icon: Lightbulb, nouns: NOUNS.concepts },
  question: { icon: MessageCircleQuestion, nouns: NOUNS.questions },
  topic: { icon: Hash, nouns: NOUNS.topics },
  subpage: { icon: File, nouns: NOUNS.subpages },
  board: { icon: Workflow, nouns: NOUNS.boards },
  connection: { icon: Spline, nouns: NOUNS.relationships },
  'connection kind': { icon: Spline, nouns: NOUNS.relationshipTypes },
  frame: { icon: Frame, nouns: NOUNS.boardFrames },
  node: { icon: MapPin, nouns: NOUNS.boardNodes },
  review: { icon: Gauge, nouns: NOUNS.questionReviews },
  attempt: { icon: Timer, nouns: NOUNS.attempts },
  view: { icon: Table2, nouns: NOUNS.savedViews },
  template: { icon: LayoutTemplate, nouns: NOUNS.templates },
  field: { icon: SlidersHorizontal, nouns: NOUNS.fields },
  choice: { icon: CircleDot, nouns: NOUNS.choices },
  folder: { icon: Folder, nouns: NOUNS.folders },
  'table view': { icon: Table2, nouns: NOUNS.tableViews },
  result: { icon: Gauge, nouns: NOUNS.practiceResults },
  document: { icon: FileText, nouns: ['text', 'texts'] },
  drawing: { icon: PenTool, nouns: ['drawing', 'drawings'] },
  file: { icon: Paperclip, nouns: ['file', 'files'] },
  setting: { icon: Settings, nouns: ['setting', 'settings'] },
};

type Counts = AiJob['created'];

export const totalOf = (counts: Counts): number =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);

/** For example "1 board, 12 concepts and 14 connections". Empty when there is nothing. */
export const sayCounts = (counts: Counts): string =>
  sayAll(
    ACTIVITY_TYPES.flatMap((type) => {
      const count = counts[type] ?? 0;
      return count > 0 ? [plural(count, ...KINDS[type].nouns)] : [];
    }),
  );
