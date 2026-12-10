import { describe, expect, it } from 'vitest';
import { toPackedName, toTargetName } from '../packedNames.js';

describe('packed names', () => {
  it('packs .gitignore as gitignore and restores it', () => {
    expect(toPackedName('.gitignore')).toBe('gitignore');
    expect(toTargetName('gitignore')).toBe('.gitignore');
  });

  it.each(['package.json', '.env.template', 'constructor'])(
    'leaves %s unchanged both ways',
    name => {
      expect(toPackedName(name)).toBe(name);
      expect(toTargetName(name)).toBe(name);
    },
  );
});
