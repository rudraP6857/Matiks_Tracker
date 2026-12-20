import fs from 'node:fs/promises';

export async function waitForLauncher(file, { timeoutMs = 15000, intervalMs = 50 } = {}) {
  if (!file) return;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fs.access(file);
      return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error('The Windows launcher did not confirm startup; no server or database was started.');
}
