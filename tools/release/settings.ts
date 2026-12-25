/** What a release needs to know. In GitHub, all four are secrets of the environment "production". */
export interface Settings {
  databaseId: string;
  address: URL;
}

const PURPOSES = {
  CLOUDFLARE_API_TOKEN: 'the key with which Cloudflare lets this script in',
  CLOUDFLARE_ACCOUNT_ID: 'the number of your Cloudflare account',
  HAOSTUDY_DATABASE_ID: 'the number of the production database',
  HAOSTUDY_URL: 'the address of the app, for example https://haostudy.your-name.workers.dev',
};

type Variables = Readonly<Record<string, string | undefined>>;

/** The placeholder in `wrangler.jsonc` consists of zeros. */
const isDatabaseId = (text: string): boolean =>
  /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(text) && /[1-9a-f]/.test(text);

/** Fails with everything that is missing at once, so that nobody has to try again for each of them. */
export function readSettings(variables: Variables): Settings {
  const value = (name: keyof typeof PURPOSES) => variables[name]?.trim() ?? '';
  const problems = (Object.keys(PURPOSES) as (keyof typeof PURPOSES)[])
    .filter((name) => !value(name))
    .map((name) => `${name} is missing: ${PURPOSES[name]}`);

  const databaseId = value('HAOSTUDY_DATABASE_ID').toLowerCase();
  if (databaseId && !isDatabaseId(databaseId)) {
    problems.push('HAOSTUDY_DATABASE_ID is not the number of a database');
  }
  const address = URL.parse(value('HAOSTUDY_URL'));
  if (value('HAOSTUDY_URL') && (address?.protocol !== 'https:' || address.pathname !== '/')) {
    problems.push('HAOSTUDY_URL has to begin with https:// and to end after the name');
  }
  if (problems.length > 0 || !address) {
    const list = problems.map((problem) => `  - ${problem}`).join('\n');
    throw new Error(
      `The release is not set up completely:\n${list}\nWhere to find and enter them: docs/deployment.md, "Setting it up once"`,
    );
  }
  return { databaseId, address };
}
