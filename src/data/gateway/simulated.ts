import { createPersistedStore, z } from '@/shared/lib/persisted-store';
import type { DataGateway } from './types';

export interface SimulationSettings {
  /** Added to every read and write, in milliseconds. */
  latency: number;
  failWrites: boolean;
  failReads: boolean;
}

/** Development switches, changed in Settings. They survive a reload on purpose. */
export const useSimulation = createPersistedStore<SimulationSettings>('simulation', {
  latency: z.number().catch(0),
  failWrites: z.boolean().catch(false),
  failReads: z.boolean().catch(false),
});

/** Makes a gateway behave like a slow or unreliable server, to exercise loading and recovery. */
export function withSimulation(gateway: DataGateway): DataGateway {
  const simulate = async (kind: 'read' | 'write') => {
    const { latency, failWrites, failReads } = useSimulation.getState();
    if (latency > 0) await new Promise((resolve) => setTimeout(resolve, latency));
    if (kind === 'write' ? failWrites : failReads) throw new Error(`Simulated ${kind} failure`);
  };
  return {
    ...gateway,
    save: async (batch) => {
      await simulate('write');
      return gateway.save(batch);
    },
    fetchChanges: async (workspaceId, since) => {
      await simulate('read');
      return gateway.fetchChanges(workspaceId, since);
    },
    getContent: async (table, id) => {
      await simulate('read');
      return gateway.getContent(table, id);
    },
    getFile: async (id) => {
      await simulate('read');
      return gateway.getFile(id);
    },
    findMentions: async (id) => {
      await simulate('read');
      return gateway.findMentions(id);
    },
    findLeading: async (conceptIds) => {
      await simulate('read');
      return gateway.findLeading(conceptIds);
    },
    readLeads: async (since) => {
      await simulate('read');
      return gateway.readLeads(since);
    },
    findParts: async (places) => {
      await simulate('read');
      return gateway.findParts(places);
    },
    findWritten: async (documentIds) => {
      await simulate('read');
      return gateway.findWritten(documentIds);
    },
    searchTexts: async (query, limit, filter) => {
      await simulate('read');
      return gateway.searchTexts(query, limit, filter);
    },
    activity: {
      readJobs: async (filter, offset) => {
        await simulate('read');
        return gateway.activity.readJobs(filter, offset);
      },
      readJob: async (id, offset) => {
        await simulate('read');
        return gateway.activity.readJob(id, offset);
      },
      takeBack: async (id, direction) => {
        await simulate('write');
        return gateway.activity.takeBack(id, direction);
      },
    },
  };
}
