import type {
  Concept,
  DocBlock,
  DrawingContent,
  Id,
  Relationship,
  RelationshipType,
} from '@/domain';

/** Which concepts of a workspace everybody can read (docs/model.md, "Sharing"). */
export interface SharedConcepts {
  /** Where everybody finds them: a page is at `<address>/<id of the concept>`. */
  address: string;
  conceptIds: Id[];
}

/** The answer to sharing one. */
export interface SharedConcept {
  link: string;
  /** Whether a drawing on it has a picture of which only a part is shown. Strangers get the whole file, and the browser cuts it. */
  hasCropped: boolean;
}

/** The page of a concept as strangers get it, with nothing in it that they must not see: `server/public/concept`. */
export interface PublicConcept {
  id: Id;
  title: string;
  /**
   * Like those of the app, except for what leads somewhere: a link is the address of a website, or the path of another page that is public. A file has the path of its content as
   * `url`. A question has its words as `text`, and as `href` the path of its page when that is public.
   */
  blocks: DocBlock[];
}

/** A drawing on such a page. */
export interface PublicDrawing {
  /** As the app stores it, with the present names of its concepts as its own words. A link stays only for what connects it, and leads to a name that means something here alone. */
  content: Pick<DrawingContent, 'format' | 'scene' | 'files'>;
  /** The concepts on it that are public. A link with one of these ids leads to that page. */
  concepts: Pick<Concept, 'id'>[];
  /** The lines that are drawn between its concepts, and their kinds. */
  lines: PublicLine[];
  kinds: PublicKind[];
}
export type PublicLine = Pick<
  Relationship,
  'id' | 'sourceId' | 'targetId' | 'typeId' | 'directed' | 'label' | 'note'
>;
export type PublicKind = Pick<RelationshipType, 'id' | 'name' | 'inverseName' | 'color' | 'line'>;

/** Where the page finds its content. */
export const PUBLIC_CONTENT = 'content';
