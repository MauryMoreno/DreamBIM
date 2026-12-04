import { describe, expect, it } from 'vitest';
import type { LibraryEntry } from '../src/library/panel/types';
import { classLabel, classesOf, countLabel, groupFolder, itemHasClass, itemName } from '../src/library/panel/grouping';

const file = (path: string, name = path.split('/').at(-1)!): LibraryEntry => ({ name, path, isDir: false });
const dir = (path: string): LibraryEntry => ({ name: path.split('/').at(-1)!, path, isDir: true });

describe('groupFolder', () => {
  it('a folder with one file directly inside collapses into that file', () => {
    const folder = dir('/lib/Mesa');
    const inside = file('/lib/Mesa/Mesa.ifcx');
    const items = groupFolder([folder], [inside]);
    expect(items).toEqual([{ kind: 'file', entry: folder, path: inside.path }]);
    expect(itemName(items[0])).toBe('Mesa');
  });

  it('a folder with two files stays a folder with count 2 and its first file by name', () => {
    const folder = dir('/lib/Muebles');
    const all = [file('/lib/Muebles/Silla.ifcx'), file('/lib/Muebles/Mesa.ifcx')];
    const items = groupFolder([folder], all);
    expect(items).toEqual([{ kind: 'folder', entry: folder, count: 2, first: '/lib/Muebles/Mesa.ifcx', files: all.map((f) => f.path) }]);
  });

  it('a folder whose only file is in a subfolder is not collapsed', () => {
    const folder = dir('/lib/Mesa');
    const inside = file('/lib/Mesa/Sub/Mesa.ifcx');
    const items = groupFolder([folder], [inside]);
    expect(items).toEqual([{ kind: 'folder', entry: folder, count: 1, first: inside.path, files: [inside.path] }]);
  });

  it('files of cwd pass through as files; order is list order', () => {
    const entries = [file('/lib/a.ifcx'), dir('/lib/D'), file('/lib/b.ifcx')];
    const items = groupFolder(entries, []);
    expect(items.map((i) => (i.kind === 'file' ? i.path : i.entry.path))).toEqual(['/lib/a.ifcx', '/lib/D', '/lib/b.ifcx']);
    expect(items.map((i) => i.kind)).toEqual(['file', 'folder', 'file']);
  });

  it('without catalog files, folders stay folders with count 0 and first null', () => {
    const folder = dir('/lib/Muebles');
    expect(groupFolder([folder], [])).toEqual([{ kind: 'folder', entry: folder, count: 0, first: null, files: [] }]);
  });
});

describe('countLabel', () => {
  const label = (dirPath: string, all: LibraryEntry[]) => {
    const item = groupFolder([dir(dirPath)], all)[0];
    return item.kind === 'folder' ? countLabel(item) : 'collapsed';
  };

  it('counts sizes when the files sit directly inside, files when they sit in subfolders; singular for one', () => {
    expect(label('/lib/Tubos', [file('/lib/Tubos/a.ifcx'), file('/lib/Tubos/b.ifcx')])).toBe('2 sizes');
    expect(label('/lib/HVAC', [file('/lib/HVAC/Ductos/a.ifcx'), file('/lib/HVAC/b.ifcx')])).toBe('2 files');
    expect(label('/lib/Mesa', [file('/lib/Mesa/Sub/Mesa.ifcx')])).toBe('1 file');
  });

  it('is null while the folder counts no file (scan running or empty)', () => {
    expect(label('/lib/Muebles', [])).toBeNull();
  });
});

describe('classLabel', () => {
  it('maps known classes and humanizes unknown ones', () => {
    expect(classLabel('IfcPipeFitting')).toBe('Pipe fittings');
    expect(classLabel('IfcFlowTerminal')).toBe('Flow Terminal');
  });
});

describe('classesOf', () => {
  const classOf = (path: string): string | null => {
    if (path.endsWith('Mesa.ifcx')) return 'IfcFurniture';
    if (path.endsWith('Silla.ifcx')) return 'IfcFurniture';
    if (path.endsWith('Luz.ifcx')) return 'IfcLightFixture';
    return null;
  };

  it('includes the classes of files inside folders and skips unknown (null)', () => {
    const entries = [dir('/lib/Muebles'), file('/lib/Puerta.ifcx'), file('/lib/nota.txt')];
    const all = [
      file('/lib/Muebles/Mesa.ifcx'),
      file('/lib/Muebles/Silla.ifcx'),
      file('/lib/Muebles/Luz.ifcx'),
      file('/lib/Puerta.ifcx'),
      file('/lib/nota.txt'),
    ];
    const items = groupFolder(entries, all);
    expect(classesOf(items, classOf)).toEqual(['Furniture', 'Lighting'].map((l) => (l === 'Furniture' ? 'IfcFurniture' : 'IfcLightFixture')));
    expect(itemHasClass(items[0], classOf, 'IfcLightFixture')).toBe(true);
    expect(itemHasClass(items[1], classOf, 'IfcLightFixture')).toBe(false);
  });
});
