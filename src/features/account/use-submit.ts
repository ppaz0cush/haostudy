import { useState, type FormEvent } from 'react';
import { reasonOf } from '@/shared/lib/format';

/** Runs what a form is for, once at a time, and keeps the reason why it failed. */
export function useSubmit(action: () => Promise<void>) {
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    setIsBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(reasonOf(reason));
    }
    setIsBusy(false);
  };
  return { submit: (event: FormEvent) => void submit(event), error, isBusy };
}
