import { firstLine, type Concept } from '@/domain';

/** The name as lists and messages have it. */
export const nameOf = ({ title }: Pick<Concept, 'title'>): string => firstLine(title) || 'Untitled';
