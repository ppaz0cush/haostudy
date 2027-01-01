import { getFolder, listFolders } from '../../folders/folders';
import { getTableView } from '../../table-views/table-views';
import { PATHS } from '../addresses';
import { firstOf } from './knowledge';
import { listed, paragraphs, type Reader } from './thing';

export const readFolder: Reader = async ({ DB: db }, id) => {
  const [{ name, ...fields }, { items }] = await Promise.all([
    getFolder(db, id),
    listFolders(db, { limit: 1_000, offset: 0 }),
  ]);
  const inIt = items.filter(({ parentId }) => parentId === id);
  return {
    title: name,
    text: paragraphs(
      'A folder on the left side of the app. It has no concepts: its table views find them by their filters.',
      listed(
        'The folders in it:',
        inIt.map((folder) => `${folder.name} (${folder.id})`),
      ),
      listed(
        'Its table views:',
        fields.tableViews.map((view) => `${view.name} (${view.id})`),
      ),
    ),
    path: PATHS.folder(id),
    fields,
  };
};

export const readTableView: Reader = async ({ DB: db }, id) => {
  const { name, ...fields } = await getTableView(db, id);
  const [folder, concepts] = await Promise.all([
    getFolder(db, fields.folderId),
    firstOf(db, { tableViewId: id, limit: 100, offset: 0 }),
  ]);
  return {
    title: name,
    text: `A table view in the folder "${folder.name}". ${
      Object.keys(fields.filter).length > 0
        ? `It shows the concepts that fit ${JSON.stringify(fields.filter)}.`
        : 'It has no filter, so it shows every concept except templates.'
    }`,
    path: PATHS.tableView({ folderId: fields.folderId, id }),
    fields,
    lists: { concepts },
  };
};
