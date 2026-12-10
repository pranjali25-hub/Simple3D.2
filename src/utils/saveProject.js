export const PROJECT_SAVE_FORMAT = {
  id: 'simple3d-project', description: 'Simple 3D project', extension: '.simple3d', type: 'application/json',
};
export const STL_SAVE_FORMAT = {
  id: 'simple3d-stl', description: 'STL mesh', extension: '.stl', type: 'model/stl',
};

export function projectBaseName(filename) {
  return filename.trim().replace(/(?:\.simple3d(?:\.json)?|\.json)$/i, '').trim();
}

export function saveFilename(name, format) {
  const trimmed = name.trim();
  let base = trimmed;
  if (format === PROJECT_SAVE_FORMAT) {
    base = projectBaseName(trimmed);
  } else if (trimmed.toLowerCase().endsWith(format.extension)) {
    base = trimmed.slice(0, -format.extension.length).trim();
  }
  if (!base) throw new Error('Enter a file name.');
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(base) || base.endsWith('.')) {
    throw new Error('Use a file name without / \\ : * ? " < > | or a trailing dot.');
  }
  if (/^(?:CON|PRN|AUX|NUL|(?:COM|LPT)[1-9¹²³]) *(?:\.|$)/i.test(base)) {
    throw new Error('That file name is reserved. Enter a different name.');
  }
  return base + format.extension;
}

export async function saveFileToLocation(pickFile, suggestedName, blob, format) {
  let file;
  try {
    file = await pickFile({
      id: format.id,
      suggestedName,
      excludeAcceptAllOption: true,
      types: [{ description: format.description, accept: { [format.type]: [format.extension] } }],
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
