const SEE_AND_SAY =
  'Tell him so, read what is there (fetch, get_graph), and say what is missing, what does not fit, and';

/** Why no tool draws: docs/decisions/0017-only-the-user-draws.md */
export const ONLY_THE_USER_DRAWS = `Only the user draws, in the app, because arranging shapes takes more computing than the free plan of this server has. ${SEE_AND_SAY} what he could draw next. If he wants you to make a diagram, offer him one in Mermaid: a \`\`\`mermaid block in the text (edit_text)`;
const ONLY_THE_USER_CONNECTS = `Only the user makes lines between concepts, in the app. ${SEE_AND_SAY} what he could connect next`;

const IS_A_CONCEPT = 'It is a concept now: use save_concepts with the `type`';

/**
 * Tools that there were until January 2027, and what to use instead. ChatGPT and others keep the list as it was when the user connected them, so they may still ask for these.
 * They can tell him the reason.
 */
export const GONE: Readonly<Record<string, string | undefined>> = {
  create_graph: ONLY_THE_USER_DRAWS,
  save_connections: ONLY_THE_USER_CONNECTS,
  save_drawing: ONLY_THE_USER_DRAWS,
  save_board: `Boards are drawings on the page of a concept now. ${ONLY_THE_USER_DRAWS}`,
  save_connection_kind: `The kinds of line belong to the lines. ${ONLY_THE_USER_CONNECTS}`,
  save_questions: `${IS_A_CONCEPT} "question". Its name is the question, and its page is the answer`,
  save_template: `${IS_A_CONCEPT} "template"`,
  save_subpage: 'There are folders instead: use save_folder',
  save_view: 'There are table views instead, in folders: use save_table_view',
  save_search_template:
    'The search has no templates any more. A table view keeps a filter: use save_table_view',
  get_screen: 'No AI sees the screen of the user any more. Ask him for the address, and use fetch',
  navigate: 'No AI opens a page for the user any more. Give him the address (`url`) of it',
};
