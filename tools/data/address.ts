export interface Answer {
  commit: string;
  builtAt: string;
  dataVersion: number;
}

/** What answers at an address: HaoStudy with its version, another program, or nothing. */
export async function askWhoIsThere(address: string): Promise<Answer | 'another program' | null> {
  try {
    const response = await fetch(`${address}/api/v1/health`, { signal: AbortSignal.timeout(5000) });
    const answer = (await response.json().catch(() => null)) as Answer | null;
    return answer?.dataVersion ? answer : 'another program';
  } catch {
    return null;
  }
}
