import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const merge = extendTailwindMerge({ extend: { theme: { text: ['2xs'] } } });

/** Joins class names; later Tailwind classes win over earlier conflicting ones. */
export const cn = (...classes: ClassValue[]): string => merge(clsx(classes));
