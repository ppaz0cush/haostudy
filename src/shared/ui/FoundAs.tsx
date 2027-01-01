import { foundAs } from '@/domain';

/** “ · K8s” behind “Kubernetes”, when that is why it is in the list. */
export function FoundAs({
  query,
  name,
  otherNames = [],
}: {
  query: string;
  name: string;
  otherNames?: readonly string[] | undefined;
}) {
  const found = foundAs(query, name, otherNames);
  return found !== undefined && <span className="text-fg-muted"> · {found}</span>;
}
