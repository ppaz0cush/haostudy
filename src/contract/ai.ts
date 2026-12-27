import { z } from 'zod';

/** What an AI, or a program with a key, may do. Only the user decides that, and can change it at any time. */
export const PERMISSIONS = ['read', 'write'] as const;
export type Permission = (typeof PERMISSIONS)[number];
export const permissionSchema = z.enum(PERMISSIONS);

/** The one address for all AIs (`server/ai`). */
export const MCP_PATH = '/mcp';
/** The page on which the user lets an AI in (`server/connect`). */
export const CONNECT_PATH = '/connect';
