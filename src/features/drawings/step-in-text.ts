import { createContext } from 'react';

/** Called right after something was done with a drawing on the page that holds it, as a step of the general history: the text around it has one of its own, and there is only one Ctrl+Z. */
export const StepInTextContext = createContext<() => void>(() => {});
