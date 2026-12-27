import { SubpageFrame } from '@/features/subpages';
import { QuestionTable } from './QuestionTable';

/** All questions, or those on a page that the user has put into Questions. */
export function QuestionsPage() {
  return (
    <SubpageFrame scope="questions">
      {(subpage) => <QuestionTable subpage={subpage} />}
    </SubpageFrame>
  );
}
