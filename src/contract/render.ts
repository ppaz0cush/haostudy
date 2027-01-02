import { z } from 'zod';
import { isPageLink, type Id, type IsoDateTime, type Space } from '@/domain';

/** A page of HTML in Render. Only the user can open it, until he makes it public. */
export interface RenderPage {
  id: string;
  /** What stands in its address, see `isPageLink`. */
  link: string;
  title: string;
  /** Names its HTML in the storage for files. */
  sha256: string;
  size: number;
  /** Whether everybody can open it who has its link, without a password. */
  isPublic: boolean;
  createdAt: IsoDateTime;
  updatedAt: IsoDateTime;
}

/** A concept that he has shared. It is in this list as long as everybody can read it who has its link (docs/model.md, "Sharing"). */
export interface ListedConcept {
  /** Its link as well. */
  id: Id;
  title: string;
  /** The workspace that it is in. */
  workspace: Space;
  /** When he has shared it. */
  since: IsoDateTime;
  updatedAt: IsoDateTime;
}

export interface RenderPages {
  /** Where they are: a page is at `<address>/<link>`. A private one is only there for whoever comes with a ticket (`POST /render/open`). */
  address: string;
  /** The newest first. */
  pages: RenderPage[];
  /** From every workspace, the one that was shared last first. */
  concepts: ListedConcept[];
}

const fields = {
  title: z.string().trim().min(1).max(1000),
  link: z.string().refine(isPageLink, 'can only have small letters, digits, "-" and "_"'),
  /** Its content has to be stored before (PUT /files/{sha256}). */
  sha256: z.string().regex(/^[0-9a-f]{64}$/, 'has to be the checksum of a file that is stored'),
};

/** It is private. Nothing becomes public in the same step in which it is added. */
export const newRenderPageSchema = z.strictObject({
  ...fields,
  /** Whoever creates it chooses the id, so that a request that is sent twice makes one page. */
  id: z.string().regex(/^pag_[a-z0-9]{12}$/, 'has to look like pag_0a1b2c3d4e5f'),
  /** For a page that has existed elsewhere before. */
  createdAt: z.iso.datetime().optional(),
});
export type NewRenderPage = z.input<typeof newRenderPageSchema>;

export const renderPageChangeSchema = z
  .strictObject({ ...fields, isPublic: z.boolean() })
  .partial();
export type RenderPageChange = z.input<typeof renderPageChangeSchema>;

/** The link of a page, also when it is private. */
export const openRenderPageSchema = z.strictObject({ link: fields.link });
