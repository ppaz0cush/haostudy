import { Rows3 } from 'lucide-react';
import type { LayoutKind } from '../layouts';
import { ConceptTable } from './ConceptTable';

export const TABLE: LayoutKind = {
  id: 'table',
  label: 'Table',
  icon: Rows3,
  Content: ConceptTable,
};
