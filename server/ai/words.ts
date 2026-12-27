import type { Route, Tool } from './tool';

/** `GET /concepts/{id}` as it is mentioned in a text, perhaps with the id of something and with parameters. */
const MENTIONED =
  /\b(GET|POST|PUT|PATCH|DELETE) (\/[\w-]+(?:\/(?:\{[^}]*\}|[\w-]+))*)(\?[\w=&…,.-]*)?/g;

const isSame = (route: string, mentioned: string): boolean => {
  const [parts, others] = [route.split('/'), mentioned.split('/')];
  return (
    parts.length === others.length &&
    parts.every((part, index) => part === others[index] || part.startsWith('{'))
  );
};

/**
 * Descriptions and errors belong to the API, so they name its routes. An AI only knows the tools, and gets the name of the one that does the
 * same. So nothing has to be written twice.
 */
export function createTranslator(tools: readonly Pick<Tool, 'name' | 'covers'>[]) {
  const routes = tools.flatMap(({ name, covers }) =>
    covers.map((route: Route) => ({ name, route: route.split(' ') as [string, string] })),
  );
  return (text: string): string =>
    text.replaceAll(MENTIONED, (whole, method: string, path: string) => {
      const found = routes.find(({ route }) => route[0] === method && isSame(route[1], path));
      return found ? found.name : whole;
    });
}
