'use strict';
// CommonJS + modern syntax mix
const fs = require('fs');
const { EventEmitter } = require('events');
import defaultThing, { named as alias } from './thing.mjs';

/** @typedef {{ id: number, name?: string }} User */

class Queue extends EventEmitter {
  static instances = 0;
  #items = [];

  constructor(limit = 10) {
    super();
    this.limit = limit;
    Queue.instances += 1;
  }

  get length() {
    return this.#items.length;
  }

  push(...values) {
    for (const value of values) {
      if (this.#items.length >= this.limit) throw new RangeError(`limit ${this.limit} reached`);
      this.#items.push(value);
      this.emit('push', value, this.length);
    }
    return this;
  }

  *[Symbol.iterator]() {
    yield* this.#items;
  }
}

function debounce(fn, wait = 100) {
  let timer = null;
  return function debounced(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

const user = { id: 1, name: 'Ada', 'quoted-key': true, [`computed_${alias}`]: null, nested: { deep: [1, 2.5, 0x1f, 1e3] } };
const { id, name: userName = 'anon', ...rest } = user;
const html = `<li class="${id % 2 ? 'odd' : 'even'}">${userName ?? 'n/a'} ${rest.nested.deep.map((n) => n * 2).join(', ')}</li>`;
const pattern = /(?<year>\d{4})-(\d{2})\/[^\s]+/gi;

async function main() {
  const q = new Queue(3).push(1, 2);
  q.on('push', (v, len) => console.log('pushed %d (len=%d)', v, len));
  try {
    const text = await fs.promises.readFile(__filename, 'utf8');
    console.info(text.length, typeof text, text instanceof String, pattern.exec(text)?.groups?.year);
  } catch ({ message }) {
    console.error(message);
  }
  if (!q.length || q.length > 2 && user.id !== undefined) {
    return void debounce(() => process.exit(0))();
  }
  for (let i = 0, n = 5; i < n; i++) do { i += 1; } while (i < 3);
  switch (typeof id) { case 'number': break; default: debugger; }
  return [...q].reduce((sum, x) => sum + x, 0) ** 2 >>> 1;
}

module.exports = { Queue, debounce, main, defaultThing };
export { Queue as default, html };
