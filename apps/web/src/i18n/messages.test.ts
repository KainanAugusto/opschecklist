import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import pt from '../../messages/pt-BR.json';

type Tree = { [key: string]: unknown };

function leaves(tree: Tree, prefix = ''): string[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? leaves(value as Tree, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );
}

describe('UI messages', () => {
  it('has exactly the same keys in en and pt-BR', () => {
    expect(leaves(pt).sort()).toEqual(leaves(en).sort());
  });
});
