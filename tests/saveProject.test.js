import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeProject, encodeProject, DEFAULT_PROJECT_VIEW, DEFAULT_PRESENTATION_SETTINGS } from '../src/utils/projectFile.js';
import { PROJECT_SAVE_FORMAT, STL_SAVE_FORMAT, projectBaseName, saveFilename, saveFileToLocation } from '../src/utils/saveProject.js';

const projectSaveFilename = name => saveFilename(name, PROJECT_SAVE_FORMAT);
const saveProjectToLocation = (pickFile, name, blob) => saveFileToLocation(pickFile, name, blob, PROJECT_SAVE_FORMAT);

test('project save names accept Unicode and keep exactly one project extension', () => {
  assert.equal(projectSaveFilename('  Café model  '), 'Café model.simple3d');
  assert.equal(projectSaveFilename('Widget.SIMPLE3D'), 'Widget.simple3d');
  assert.equal(projectSaveFilename('Widget.SIMPLE3D.JSON'), 'Widget.simple3d');
  assert.equal(projectSaveFilename('Widget.json'), 'Widget.simple3d');
  assert.equal(projectBaseName('Widget v2.simple3d'), 'Widget v2');
  assert.equal(projectBaseName('Widget v2.simple3d.json'), 'Widget v2');
});

test('empty, path-like and reserved names are rejected', () => {
  for (const name of ['', '   ', '.simple3d', '.simple3d.json', '../model', 'folder\\model', 'Test:Part', 'Test.', 'NUL', 'COM1.model']) {
    assert.throws(() => projectSaveFilename(name), /file name/i, name);
  }
});

test('STL export uses its own extension, picker filter and suggested name', async () => {
  assert.equal(saveFilename('Cover.STL', STL_SAVE_FORMAT), 'Cover.stl');
  assert.equal(saveFilename('Cover.v2', STL_SAVE_FORMAT), 'Cover.v2.stl');
  assert.throws(() => saveFilename('.stl', STL_SAVE_FORMAT), /file name/i);
  const name = await saveFileToLocation(async options => {
    assert.equal(options.id, 'simple3d-stl');
    assert.equal(options.suggestedName, 'Cover.stl');
    assert.deepEqual(options.types[0].accept, { 'model/stl': ['.stl'] });
    throw new DOMException('Canceled', 'AbortError');
  }, 'Cover.stl', new Blob(), STL_SAVE_FORMAT);
  assert.equal(name, null);
});

test('native save suggests the editable name, writes a readable project and returns the final name', async () => {
  const scene = { objects: {}, view: DEFAULT_PROJECT_VIEW, presentationSettings: DEFAULT_PRESENTATION_SETTINGS };
  const blob = new Blob([encodeProject(scene)], { type: 'application/json' });
  const operations = [];
  const name = await saveProjectToLocation(async options => {
    assert.equal(options.suggestedName, 'Widget.simple3d');
    assert.deepEqual(options.types[0].accept['application/json'], ['.simple3d']);
    return {
      name: 'Widget final.simple3d',
      async createWritable() {
        return {
          async write(data) {
            assert.deepEqual(decodeProject(await data.text()), decodeProject(encodeProject(scene)));
            operations.push('write');
          },
          async close() { operations.push('close'); },
        };
      },
    };
  }, 'Widget.simple3d', blob);
  assert.equal(name, 'Widget final.simple3d');
  assert.deepEqual(operations, ['write', 'close']);
});

test('canceling the picker returns without reporting a save', async () => {
  const name = await saveProjectToLocation(async () => {
    throw new DOMException('Canceled', 'AbortError');
  }, 'Widget.simple3d', new Blob());
  assert.equal(name, null);
});

test('a blocked picker directs the user to the download option', async () => {
  await assert.rejects(saveProjectToLocation(async () => {
    throw new DOMException('Blocked', 'SecurityError');
  }, 'Widget.simple3d', new Blob()), /Use Download/);
});

test('write and close errors both abort the stream and propagate the failure', async () => {
  for (const failingOperation of ['write', 'close']) {
    let aborted = false;
    const failure = new DOMException('Storage unavailable', 'AbortError');
    await assert.rejects(saveProjectToLocation(async () => ({
      async createWritable() {
        return {
          async write() { if (failingOperation === 'write') throw failure; },
          async close() { if (failingOperation === 'close') throw failure; },
          async abort() { aborted = true; },
        };
      },
    }), 'Widget.simple3d', new Blob()), error => error === failure);
    assert.equal(aborted, true);
  }
});
