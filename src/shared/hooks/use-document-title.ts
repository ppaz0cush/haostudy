import { useEffect } from 'react';
import { SPACE } from '../config/space';

const APP = { main: 'HaoStudy', draft: 'Draft', wiki: 'Wiki', tech: 'Tech', life: 'Life' }[SPACE];

export function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} · ${APP}` : APP;
  }, [title]);
}
