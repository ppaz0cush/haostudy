import type { ColorName, Drawing, Folder, Priority, Status, TableView } from '@/domain';
import life from './life.yaml';

/** One of the files, which are easier to write than records. Keys become ids: `pod` is `cpt_pod`, `top_pod`. */
export interface ExampleFile {
  /** `in` is the one above it, which can be in another file. */
  topics: Record<string, { name: string; color: ColorName; in?: string }>;
  concepts: Record<string, ExampleConcept>;
  /** As `parseRelations` reads it. */
  lines: string;
  /** What is noted on a line, by “source--target”. */
  'line-notes'?: Record<string, string>;
}

interface ExampleConcept {
  name: string;
  'other-names'?: string[];
  /** Key of a type. An idea without it. */
  type?: string;
  topics: string[];
  status: Status;
  priority: Priority;
  /** Markdown, in which `drawing:<id>` shows one of the drawings. */
  page?: string;
  missed?: string;
  /** Before how many days, and how it went: “12 good”. The first time first. */
  practiced?: string[];
  /** Of a question: the keys of the concepts that it is about. */
  asks?: string[];
  kind?: string;
  minutes?: number;
  amount?: number;
}

export type ExampleDrawing = Pick<Drawing, 'id' | 'content'>;
/** In their order. A table view belongs to the folder before it. */
export type ExampleFolder = Pick<Folder, 'id' | 'name' | 'parentId'> & {
  views: Pick<
    TableView,
    'id' | 'name' | 'filter' | 'columns' | 'layout' | 'defaults' | 'practiceOrder'
  >[];
};

export const TECH_FILES: readonly ExampleFile[] = Object.values(
  import.meta.glob<ExampleFile>('./tech/*.yaml', { eager: true, import: 'default' }),
);
export const LIFE_FILES: readonly ExampleFile[] = [life as ExampleFile];
