import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AddressInfo } from 'net';
import createDb from '../../src/db.js';
import { createServer } from '../../src/server/index.js';
import { RemoteTaskApi } from '../../src/tasks/remoteTaskApi.class.js';
import { TaskStatus } from '../../src/types/task.interface.js';

// Runs the remote client against a real server, as the CLI does with KEEPON_SERVER
describe('RemoteTaskApi', () => {
  let dir: string;
  let server: ReturnType<typeof createServer>;
  let api: RemoteTaskApi;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keepon-remote-'));
    server = createServer({
      db: await createDb(path.join(dir, 'tasks.json')),
      archivedb: await createDb(path.join(dir, 'archive.tasks.json')),
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    api = new RemoteTaskApi(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('rejects a server that is not a URL', () => {
    expect(() => new RemoteTaskApi('casa')).toThrow('KEEPON_SERVER must be a URL');
  });

  it('runs the whole task lifecycle', async () => {
    const a = await api.create({ title: 'A', description: '', urgency: 9, importance: 9, estimatedTime: 5 });
    await api.create({ title: 'B', description: 'b', urgency: 1, importance: 1, estimatedTime: 5 });
    expect(a.externalId).toBe(1);
    expect((await api.get('1')).title).toBe('A');

    const started = await api.update('1', { status: TaskStatus.InProgress, startedAt: new Date() });
    expect(started.status).toBe('in-progress');
    await api.update('2', { status: TaskStatus.Blocked });

    const page = await api.getAll({ limit: 10, statusExcludeFilter: [TaskStatus.Blocked] });
    expect(page.data.map((t) => t.title)).toEqual(['A']);
    expect((await api.getAll({ limit: Infinity })).limit).toBe(Infinity);

    await api.update('1', { status: TaskStatus.Done });
    expect(await api.clearCompleted()).toBe(1);
    await api.reindex();
    expect((await api.get('1')).title).toBe('B');

    await api.delete('1');
    expect((await api.getAll()).total).toBe(0);
  });

  it('passes on the server error messages', async () => {
    await expect(api.get('99')).rejects.toThrow('No task 99');
    await expect(api.get('abc')).rejects.toThrow(`"abc" isn't a task ID`);
  });

  it('says when the server is unreachable', async () => {
    const offline = new RemoteTaskApi('http://127.0.0.1:1');
    await expect(offline.getAll()).rejects.toThrow("Can't reach the keepOn server at http://127.0.0.1:1");
  });
});
