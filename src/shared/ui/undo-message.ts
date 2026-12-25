/** What undo reports. The data layer creates it; the interface only says it. */
export interface UndoOutcome {
  label: string;
  /** False when everything stayed as it was. */
  done: boolean;
}

/** One message for all steps, so that pressing the key repeatedly replaces it. */
export function undoMessage(verb: 'undone' | 'redone', { label, done }: UndoOutcome) {
  // Labels contain names, so only the first letter changes.
  const action = label.charAt(0).toLowerCase() + label.slice(1);
  return {
    id: 'undo',
    title: done
      ? `${verb === 'undone' ? 'Undone' : 'Redone'}: ${action}`
      : `Not ${verb}: ${action}`,
    description: done
      ? undefined
      : 'Everything was kept, because it has been changed or used since.',
  };
}
