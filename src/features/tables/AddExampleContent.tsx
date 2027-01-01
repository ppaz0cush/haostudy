import { BookOpen } from 'lucide-react';
import { fitSnapshot, replaceWorkspace, useEntities } from '@/data';
import { SPACE } from '@/shared/config/space';
import { reasonOf } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';
import { showProgress, tell } from '@/shared/ui/overlays';

const LABEL = 'Preparing the example content';

/** For somebody who wants to look around first. Nothing at all as soon as there is a concept, because it takes the place of everything in the workspace. */
export function AddExampleContent() {
  const isEmpty = useEntities((state) => state.concepts.size === 0);
  if (!isEmpty) return null;
  return (
    <Button icon={BookOpen} onClick={() => void add()}>
      Add example content
    </Button>
  );
}

/** After a success, the dialog stays until the page has loaded again. What was there is put aside, and can be brought back in the settings. */
async function add(): Promise<void> {
  if (SPACE !== 'tech' && SPACE !== 'life') return;
  showProgress({ label: LABEL, value: 0 });
  try {
    const { generateExample } = await import('@/mock-data/example/generate-example');
    const { snapshot } = fitSnapshot(generateExample(SPACE));
    // Another tab may have written something since this one was looked at.
    if (useEntities.getState().concepts.size > 0) throw new Error('There are concepts by now.');
    await replaceWorkspace(snapshot, {
      source: 'example',
      onProgress: (value) => showProgress({ label: LABEL, value }),
    });
  } catch (error) {
    showProgress(null);
    await tell('The example content could not be added', `${reasonOf(error)} Nothing was changed.`);
  }
}
