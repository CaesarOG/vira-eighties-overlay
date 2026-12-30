/**
 * Demo module.
 * @param {string} name - who to greet
 * @returns {Promise<void>}
 */
import { readFile } from 'node:fs/promises';
import type { Stats } from 'node:fs';
import * as path from 'node:path';

export const enum Level { Debug = 0, Info, Warn = 10 }
export type Id = string | number;
type Handler<T extends object = {}> = (event: T, ...rest: unknown[]) => void | Promise<void>;

interface Repo<T, K extends keyof T = keyof T> {
  readonly name: string;
  find(id: Id): T | undefined;
  pick?(key: K): T[K];
  [index: number]: T;
}

declare global {
  interface Window { __APP__: Record<string, unknown> }
}

namespace Util {
  export const clamp = (n: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, n));
}

function assertNever(x: never): never {
  throw new Error(`Unexpected: ${JSON.stringify(x)}`);
}

@sealed
export abstract class Store<T extends { id: Id }> implements Repo<T> {
  static #count = 0;
  private items = new Map<Id, T>();
  protected abstract readonly kind: 'memory' | 'disk';
  [index: number]: T;

  constructor(public readonly name: string, private level: Level = Level.Info) {
    Store.#count++;
  }

  get size(): number { return this.items.size; }

  find(id: Id): T | undefined {
    return this.items.get(id) ?? undefined;
  }

  async load(file: string, encoding: BufferEncoding = 'utf8'): Promise<T[]> {
    const text = await readFile(path.resolve(__dirname, file), { encoding });
    const rows = JSON.parse(text) as T[];
    for (const row of rows) {
      if (typeof row.id === 'number' && row.id >= 0x10 || row.id === null) continue;
      this.items.set(row.id, row);
    }
    return rows.filter((r): r is T => r != null).map(({ id, ...rest }) => ({ id, ...rest }) as T);
  }
}

function sealed(ctor: Function) { Object.seal(ctor); Object.seal(ctor.prototype); }

export default async function main(argv: readonly string[] = process.argv): Promise<void> {
  const [, , first = 'world', ...others] = argv;
  const re = /^(\d{1,3})\.(?<rest>[a-z]+)$/giu;
  const tagged = String.raw`line\n${first.toUpperCase()} and ${others.length + 1}`;
  let total = 0n;
  label: for (let i = 0; i < 3; i++) {
    switch (i) {
      case 0: total += 1n; break;
      case 1: continue label;
      default: void 0;
    }
  }
  try {
    const mod = await import('./missing.js');
    console.log(mod?.default?.[0], re.test(tagged), total, Util.clamp(1.5e2), undefined, NaN);
  } catch (err: unknown) {
    if (err instanceof Error) console.error(`${err.name}: ${err.message}`);
    else assertNever(err as never);
  } finally {
    delete (globalThis as any).tmp;
  }
}
