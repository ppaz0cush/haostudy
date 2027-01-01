import { ONLY_HE_DRAWS } from '../../documents/text';

/** For whoever wants to draw. */
export const ONLY_THE_USER_DRAWS = `${ONLY_HE_DRAWS} (edit_text). You see what he has drawn (fetch), so you can also say what is missing, what does not fit, and what he could draw next`;

const IS_A_CONCEPT = 'It is a concept now: use save_concepts with the `type`';

/**
 * Tools that there were until January 2027, and what to use instead. ChatGPT and others keep the list as it was when the user connected them, so they may still ask for these.
 * They can tell him the reason.
 */
export const GONE: Readonly<Record<string, string | undefined>> = {
  create_graph: ONLY_THE_USER_DRAWS,
  save_connections: 'They are called lines now: use save_lines',
  save_drawing: ONLY_THE_USER_DRAWS,
  save_board: `Boards are drawings on the page of a concept now. ${ONLY_THE_USER_DRAWS}`,
  save_connection_kind: 'Use save_line_kind',
  save_questions: `${IS_A_CONCEPT} "question". Its name is the question, and its page is the answer`,
  save_template: `${IS_A_CONCEPT} "template"`,
  save_subpage: 'There are folders instead: use save_folder',
  save_view: 'There are table views instead, in folders: use save_table_view',
  save_search_template:
    'The search has no templates any more. A table view keeps a filter: use save_table_view',
  get_screen: 'No AI sees the screen of the user any more. Ask him for the address, and use fetch',
  navigate: 'No AI opens a page for the user any more. Give him the address (`url`) of it',
};
