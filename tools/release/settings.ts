/** What a release needs to know. In GitHub, all four are secrets of the environment "production". */
export interface Settings {
  databaseId: string;
  address: URL;
}

const DATABASE = {
  CLOUDFLARE_API_TOKEN: 'the key with which Cloudflare lets this script in',
  CLOUDFLARE_ACCOUNT_ID: 'the number of your Cloudflare account',
  HAOSTUDY_DATABASE_ID: 'the number of the production database',
};
const ADDRESS = {
  HAOSTUDY_URL: 'the address of the app, for example https://haostudy.your-name.workers.dev',
};

type Variables = Readonly<Record<string, string | undefined>>;

/** The placeholder in `wrangler.jsonc` consists of zeros. */
const isDatabaseId = (text: string): boolean =>
  /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(text) && /[1-9a-f]/.test(text);

const isAddress = (text: string): boolean => {
  const address = URL.parse(text);
  return address?.protocol === 'https:' && address.pathname === '/';
};

const valueOf = (variables: Variables, name: string): string => variables[name]?.trim() ?? '';

export function readSettings(variables: Variables): Settings {
  requireAll(variables, { ...DATABASE, ...ADDRESS });
  return {
    databaseId: valueOf(variables, 'HAOSTUDY_DATABASE_ID').toLowerCase(),
    address: new URL(valueOf(variables, 'HAOSTUDY_URL')),
  };
}

/** For a backup, which does not need the app. */
export function readDatabaseId(variables: Variables): string {
  requireAll(variables, DATABASE);
  return valueOf(variables, 'HAOSTUDY_DATABASE_ID').toLowerCase();
}

/** Fails with everything that is wrong at once, so that nobody has to try again for each of them. */
function requireAll(variables: Variables, purposes: Readonly<Record<string, string>>): void {
  const problems = Object.entries(purposes).flatMap(([name, purpose]) => {
    const value = valueOf(variables, name);
    if (!value) return [`${name} is missing: ${purpose}`];
    if (name === 'HAOSTUDY_DATABASE_ID' && !isDatabaseId(value.toLowerCase())) {
      return [`${name} is not the number of a database`];
    }
    if (name === 'HAOSTUDY_URL' && !isAddress(value)) {
      return [`${name} has to begin with https:// and to end after the name`];
    }
    return [];
  });
  if (problems.length === 0) return;
  const list = problems.map((problem) => `  - ${problem}`).join('\n');
  throw new Error(
    `This is not set up completely:\n${list}\nWhere to find and enter them: docs/deployment.md, "Setting it up once"`,
  );
}
