import { create } from 'zustand';
import type { Lead, Position } from '@/contract';
import type { DrawingLead, Id, TextLead } from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { useMentionsVersion } from './mentions';
import { getGateway } from './persistence';

/** What the server has said of all texts and drawings. Whose page a text is, and whether that still exists, is in memory anyway. */
export interface KnownLeads {
  texts: ReadonlyMap<Id, TextLead>;
  drawings: ReadonlyMap<Id, DrawingLead>;
  /** Up to where this is true. Null before the first answer. */
  position: Position | null;
}
export const useLeads = create<KnownLeads>()(() => ({
  texts: new Map(),
  drawings: new Map(),
  position: null,
}));

function learn(leads: readonly Lead[], isAll: boolean, position: Position): void {
  if (!isAll && leads.length === 0) return useLeads.setState({ position });
  const known = useLeads.getState();
  const texts = new Map(isAll ? [] : known.texts);
  const drawings = new Map(isAll ? [] : known.drawings);
  for (const { table, id, conceptIds, drawingIds, format } of leads) {
    if (table === 'documents') {
      if (conceptIds.length + drawingIds.length > 0) texts.set(id, { conceptIds, drawingIds });
      else texts.delete(id);
    } else if (format === null) drawings.delete(id);
    else drawings.set(id, { conceptIds, format });
  }
  useLeads.setState({ texts, drawings, position });
}

/** Something may have changed since the server was asked last. */
let isBehind = true;
let asking: Promise<void> | null = null;

/** Asks what has changed, and again when something has changed meanwhile. One after the other, so that an older answer never replaces a newer one. */
function catchUp(): Promise<void> {
  asking ??= (async () => {
    while (isBehind) {
      isBehind = false;
      try {
        const { leads, isAll, ...position } = await getGateway().readLeads(
          useLeads.getState().position,
        );
        learn(leads, isAll, position);
      } catch (error) {
        isBehind = true;
        throw error;
      }
    }
  })().finally(() => (asking = null));
  return asking;
}

/** For whoever needs what is there now. Fails when the server cannot be asked. */
export async function readLeadsNow(): Promise<void> {
  isBehind = true;
  await catchUp();
}

/** Without a connection, what is known stays, and `noteContact` asks again. */
const askInBackground = (): void => void catchUp().catch(console.warn);

/** From now on, this tab knows what is in texts and drawings. Called once, when the workspace is open. */
export function startLeads(): void {
  if (!IS_NEW) return;
  // It goes up after everything that could change a link, in this tab and elsewhere.
  useMentionsVersion.subscribe(() => {
    isBehind = true;
    askInBackground();
  });
  askInBackground();
}

/** The server was there a moment ago, so what could not be asked before can be asked now. */
export function noteContact(): void {
  if (IS_NEW && isBehind && !asking) askInBackground();
}
