import { describe, test, expect } from 'vitest';
import { classifyItems, hasStatus, type StoredItem } from '../patchStatus.js';

const ID = 'contentTypes:Tile';
const stored: StoredItem = { local: 'L0', server: 'S0' };

// one item: local hash, server hash, stored hashes (undefined = absent)
const classifyOne = (local?: string, server?: string, storedItem?: StoredItem) =>
  classifyItems(
    { local: local ? { [ID]: local } : {}, server: server ? { [ID]: server } : {} },
    storedItem ? { [ID]: storedItem } : {},
  );

describe('classifyItems with stored state', () => {
  test.each([
    { name: 'unchanged', local: 'L0', server: 'S0', expected: { status: 'unchanged' } },
    {
      name: 'changed locally',
      local: 'L1',
      server: 'S0',
      expected: { status: 'changed' },
    },
    {
      name: 'changed on the server',
      local: 'L0',
      server: 'S1',
      expected: { status: 'outdated' },
    },
    {
      name: 'changed on both sides',
      local: 'L1',
      server: 'S1',
      expected: { status: 'conflict', reason: 'bothChanged' },
    },
    {
      name: 'changed on both sides to the same content',
      local: 'X',
      server: 'X',
      expected: { status: 'inSync' },
    },
    {
      name: 'changed locally to match the server',
      local: 'S0',
      server: 'S0',
      expected: { status: 'inSync' },
    },
    { name: 'removed locally', server: 'S0', expected: { status: 'removed' } },
    {
      name: 'removed locally and changed on the server',
      server: 'S1',
      expected: { status: 'removed' },
    },
    {
      name: 'deleted on the server',
      local: 'L0',
      expected: { status: 'deletedOnServer' },
    },
    {
      name: 'changed locally and deleted on the server',
      local: 'L1',
      expected: { status: 'conflict', reason: 'deletedOnServer' },
    },
    { name: 'gone from both sides', expected: { status: 'gone' } },
  ])('$name', ({ local, server, expected }) => {
    expect(classifyOne(local, server, stored)).toEqual([{ id: ID, ...expected }]);
  });
});

describe('classifyItems without stored state', () => {
  test.each([
    { name: 'new', local: 'L0', expected: { status: 'new' } },
    {
      name: 'equal to the server copy',
      local: 'X',
      server: 'X',
      expected: { status: 'inSync' },
    },
    {
      name: 'different from the server copy',
      local: 'L0',
      server: 'S0',
      expected: { status: 'conflict', reason: 'noState' },
    },
  ])('$name', ({ local, server, expected }) => {
    expect(classifyOne(local, server)).toEqual([{ id: ID, ...expected }]);
  });

  test('leaves out server items that are neither local nor stored', () => {
    expect(classifyOne(undefined, 'S0')).toEqual([]);
  });
});

describe('classifyItems with serverAsLocal hashes', () => {
  const classifyAsLocal = (
    local: string,
    serverAsLocal: string,
    storedItem?: StoredItem,
  ) =>
    classifyItems(
      {
        local: { [ID]: local },
        server: { [ID]: 'S0' },
        serverAsLocal: { [ID]: serverAsLocal },
      },
      storedItem ? { [ID]: storedItem } : {},
    );

  test('matches local hashes against the serverAsLocal ones', () => {
    expect(classifyAsLocal('X', 'X')).toEqual([{ id: ID, status: 'inSync' }]);
    expect(classifyAsLocal('L1', 'X', stored)).toEqual([{ id: ID, status: 'changed' }]);
  });

  test('detects server changes from the server hashes only', () => {
    expect(classifyAsLocal('L0', 'X', stored)).toEqual([{ id: ID, status: 'unchanged' }]);
  });
});

test('classifies every item, sorted by id', () => {
  const result = classifyItems(
    {
      local: {
        'contentTypes:Tile': 'L1',
        'propertyGroups:seo': 'G0',
        'contentTypes:Hero': 'H0',
      },
      server: {
        'contentTypes:Tile': 'S0',
        'contentTypes:Hero': 'H0',
        'contentTypes:Other': 'O0',
      },
    },
    {
      'contentTypes:Tile': stored,
      'displayTemplates:Old': { local: 'D0', server: 'D0' },
    },
  );

  expect(result).toEqual([
    { id: 'contentTypes:Hero', status: 'inSync' },
    { id: 'contentTypes:Tile', status: 'changed' },
    { id: 'displayTemplates:Old', status: 'gone' },
    { id: 'propertyGroups:seo', status: 'new' },
  ]);
});

test('hasStatus matches any of the given statuses', () => {
  const statuses = [
    { id: 'a', status: 'changed' },
    { id: 'b', status: 'new' },
    { id: 'c', status: 'conflict', reason: 'noState' },
  ] as const;

  expect(statuses.filter(hasStatus('changed', 'conflict')).map(it => it.id)).toEqual([
    'a',
    'c',
  ]);
});
