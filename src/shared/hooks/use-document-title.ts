import { useEffect } from 'react';
import { SPACE } from '../config/space';

const APP = SPACE === 'draft' ? 'Draft' : 'HaoStudy';

export function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    document.title = title ? `${title} · ${APP}` : APP;
  }, [title]);
}
