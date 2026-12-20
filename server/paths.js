import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const dataDir = path.join(rootDir, 'data');
export function dataFiles(directory = dataDir) {
  return {
    workspaces: path.join(directory, 'workspaces.json'),
    auth: path.join(directory, 'matiks-auth.json'),
    bridge: path.join(directory, 'matiks-bridge.json'),
    vapid: path.join(directory, 'vapid.json'),
  };
}
