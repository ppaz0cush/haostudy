import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseDevPort, choosePort, DEV_PORT, isFree, usualPort } from '../../tools/ports.ts';

afterEach(() => vi.unstubAllEnvs());

describe('the port of the app', () => {
  it('comes from the option, then from PORT, and is the usual one otherwise', () => {
    vi.stubEnv('PORT', '5191');
    expect(choosePort('5192', 5180)).toBe(5192);
    expect(choosePort(undefined, 5180)).toBe(5191);
    vi.stubEnv('PORT', '');
    expect(choosePort(undefined, 5180)).toBe(5180);
  });

  it.each(['abc', '', '80', '99999', '5180.5'])('is not “%s”', (chosen) => {
    expect(() => choosePort(chosen, 5180)).toThrow(`“${chosen}” cannot be used as a port`);
  });

  it.each(['127.0.0.1', '::1'])('is in use when another program listens at %s', async (host) => {
    const other = createServer().listen(0, host);
    await once(other, 'listening');
    const { port } = other.address() as AddressInfo;
    expect(await isFree(port)).toBe(false);
    other.close();
    await once(other, 'close');
    expect(await isFree(port)).toBe(true);
  });

  it('belongs to the data of the user, and other data gets a free one', async () => {
    vi.stubEnv('HAOSTUDY_DATA', '/home/user/data');
    expect(await usualPort('/home/user/data')).toBe(5180);
    expect(await usualPort('/tmp/example')).not.toBe(5180);
  });
});

describe('the port for development', () => {
  it('may be the next free one, so that several agents can work at the same time', async () => {
    vi.stubEnv('PORT', '');
    expect(await chooseDevPort(undefined)).toEqual({ port: DEV_PORT, strictPort: false });
  });

  it('is exactly the one that was chosen, or none', async () => {
    const other = createServer().listen(0);
    await once(other, 'listening');
    const { port } = other.address() as AddressInfo;
    await expect(chooseDevPort(String(port))).rejects.toThrow(`Something else uses port ${port}`);
    vi.stubEnv('PORT', String(port));
    await expect(chooseDevPort(undefined)).rejects.toThrow(`Something else uses port ${port}`);
    other.close();
    await once(other, 'close');
    expect(await chooseDevPort(undefined)).toEqual({ port, strictPort: true });
  });

  it('is never that of the user', async () => {
    await expect(chooseDevPort('5180')).rejects.toThrow('The app of the user uses port 5180');
  });
});
