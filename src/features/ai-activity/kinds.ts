import {
  CircleDot,
  FileText,
  Folder,
  Gauge,
  Globe,
  Hash,
  Lightbulb,
  Paperclip,
  PenTool,
  Settings,
  SlidersHorizontal,
  Spline,
  Table2,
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
  topic: { icon: Hash, nouns: NOUNS.topics },
  line: { icon: Spline, nouns: NOUNS.relationships },
  'kind of line': { icon: Spline, nouns: NOUNS.relationshipTypes },
  field: { icon: SlidersHorizontal, nouns: NOUNS.fields },
  choice: { icon: CircleDot, nouns: NOUNS.choices },
  folder: { icon: Folder, nouns: NOUNS.folders },
  'table view': { icon: Table2, nouns: NOUNS.tableViews },
  result: { icon: Gauge, nouns: NOUNS.practiceResults },
  document: { icon: FileText, nouns: ['page', 'pages'] },
  drawing: { icon: PenTool, nouns: ['drawing', 'drawings'] },
  file: { icon: Paperclip, nouns: ['file', 'files'] },
  setting: { icon: Settings, nouns: ['setting', 'settings'] },
  'page of Render': { icon: Globe, nouns: ['page in Render', 'pages in Render'] },
};

type Counts = AiJob['created'];

export const totalOf = (counts: Counts): number =>
  Object.values(counts).reduce((sum, count) => sum + count, 0);

/** For example "1 folder, 12 concepts and 14 results". Empty when there is nothing. */
export const sayCounts = (counts: Counts): string =>
  sayAll(
    ACTIVITY_TYPES.flatMap((type) => {
      const count = counts[type] ?? 0;
      return count > 0 ? [plural(count, ...KINDS[type].nouns)] : [];
    }),
  );
