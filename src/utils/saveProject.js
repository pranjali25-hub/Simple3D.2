export const PROJECT_FILE_EXTENSION = '.simple3d';
export const PROJECT_FILE_TYPE = 'application/json';

export function projectBaseName(filename) {
  return filename.trim().replace(/(?:\.simple3d(?:\.json)?|\.json)$/i, '').trim();
}

export function projectSaveFilename(name) {
  const base = projectBaseName(name);
  if (!base) throw new Error('Enter a file name.');
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(base) || base.endsWith('.')) {
    throw new Error('Use a file name without / \\ : * ? " < > | or a trailing dot.');
  }
  if (/^(?:CON|PRN|AUX|NUL|(?:COM|LPT)[1-9¹²³]) *(?:\.|$)/i.test(base)) {
    throw new Error('That file name is reserved. Enter a different name.');
  }
  return base + PROJECT_FILE_EXTENSION;
}

export async function saveProjectToLocation(pickFile, suggestedName, blob) {
  let file;
  try {
    file = await pickFile({
      id: 'simple3d-project',
      suggestedName,
      excludeAcceptAllOption: true,
      types: [{ description: 'Simple 3D project', accept: { [PROJECT_FILE_TYPE]: [PROJECT_FILE_EXTENSION] } }],
    });
  } catch (error) {
    if (error.name === 'AbortError') return null;
    if (error.name === 'SecurityError') {
      throw new Error('This browser window could not open the save dialog. Use Download instead.');
    }
    throw error;
  }

  const writable = await file.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (error) {
    try {
      await writable.abort();
    } catch {
      // The browser may already have closed the stream.
    }
    throw error;
  }
  return file.name;
}
