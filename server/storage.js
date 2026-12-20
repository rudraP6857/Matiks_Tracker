import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { dataDir, dataFiles, rootDir } from './paths.js';
import { sanitizeState } from './workspace.js';

export async function readJson(file, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function jsonWriter(file, { pretty = false, mode } = {}) {
  let queue = Promise.resolve();
  return (value) => {
    const snapshot = value === null ? null : JSON.stringify(value, null, pretty ? 2 : undefined);
    queue = queue
      .catch(() => {})
      .then(async () => {
        if (snapshot === null) {
          try {
            await fs.unlink(file);
          } catch (error) {
            if (error.code !== 'ENOENT') throw error;
          }
          return;
        }
        const temp = `${file}.tmp`;
        await fs.writeFile(temp, snapshot, mode ? { mode } : undefined);
        await fs.rename(temp, file);
      });
    return queue;
  };
}

const workspaceSchema = new mongoose.Schema(
  {
    workspaceId: { type: String, required: true, unique: true, index: true },
    state: { type: mongoose.Schema.Types.Mixed, default: null },
    subscriptions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    lastSent: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now },
  },
  { minimize: false },
);

export async function createWorkspaceStore({ directory = dataDir, env = process.env } = {}) {
  await fs.mkdir(directory, { recursive: true });
  const files = dataFiles(directory);
  const write = jsonWriter(files.workspaces, { pretty: true });
  const stored = await readJson(files.workspaces, {});
  const local = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  let database = 'local';
  let memoryServer;
  let Workspace;

  async function connect() {
    let uri = env.MONGODB_URI;
    if (!uri && env.NODE_ENV !== 'production') {
      try {
        const { MongoMemoryServer } = await import('mongodb-memory-server-core');
        const dbPath = path.join(rootDir, '.local', 'share', 'matiks', 'mongo');
        await fs.mkdir(dbPath, { recursive: true });
        if (process.platform === 'linux' && !env.MONGOMS_DISTRO) {
          try {
            const os = await fs.readFile('/etc/os-release', 'utf8');
            if (/^ID=debian$/m.test(os) && /^VERSION_ID="?13"?$/m.test(os))
              process.env.MONGOMS_DISTRO = 'debian-12';
          } catch {}
        }
        if (!env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER)
          process.env.MONGOMS_DOWNLOAD_IGNORE_MISSING_HEADER = 'true';
        memoryServer = await MongoMemoryServer.create({
          binary: { version: '7.0.14', downloadDir: path.join(rootDir, '.cache', 'mongodb-binaries') },
          instance: {
            dbPath,
            storageEngine: 'wiredTiger',
            args: [
              '--wiredTigerCacheSizeGB',
              '0.25',
              '--setParameter',
              'diagnosticDataCollectionEnabled=false',
            ],
          },
        });
        uri = memoryServer.getUri('matiks-streak-studio');
      } catch (error) {
        console.warn(
          '[database] Embedded MongoDB unavailable; using persistent local fallback:',
          error.message,
        );
      }
    }
    if (uri) {
      try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
        Workspace = mongoose.models.Workspace || mongoose.model('Workspace', workspaceSchema);
        await Workspace.init();
        for (const record of await Workspace.find({}).lean()) local[record.workspaceId] = record;
        database = 'mongodb';
        console.log('[database] MongoDB connected');
      } catch (error) {
        console.warn('[database] MongoDB connection failed; using persistent local fallback:', error.message);
      }
    } else if (env.NODE_ENV === 'production')
      console.warn('[database] Set MONGODB_URI for production. Using persistent local fallback.');
  }

  async function get(id) {
    if (Workspace) return (await Workspace.findOne({ workspaceId: id }).lean()) || local[id] || null;
    return local[id] || null;
  }
  async function update(id, patch) {
    local[id] = { ...(local[id] || {}), workspaceId: id, ...patch, updatedAt: new Date().toISOString() };
    await write(local);
    if (Workspace)
      return Workspace.findOneAndUpdate(
        { workspaceId: id },
        { $set: { ...patch, updatedAt: new Date() } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      ).lean();
    return local[id];
  }
  async function all() {
    const merged = new Map(Object.entries(local));
    if (Workspace)
      for (const record of await Workspace.find({}).lean()) merged.set(record.workspaceId, record);
    return [...merged.values()];
  }
  async function close() {
    try {
      await mongoose.disconnect();
    } catch {}
    if (memoryServer)
      try {
        await memoryServer.stop({ doCleanup: false, force: false });
      } catch {}
  }

  await connect();
  for (const record of await all()) {
    if (record.state && record.state.version !== 2)
      await update(record.workspaceId, {
        state: { ...sanitizeState(record.state, env), updatedAt: new Date().toISOString() },
      });
  }
  return { get, update, all, close, database: () => database };
}
