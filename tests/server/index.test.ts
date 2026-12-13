import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AddressInfo } from 'net';
import createDb from '../../src/db.js';
import { createServer } from '../../src/server/index.js';

describe('web server', () => {
  let dir: string;
  let server: ReturnType<typeof createServer>;
  let base: string;

  const call = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + url, {
      method,
      headers: method === 'GET' ? headers : { 'Content-Type': 'application/json', ...headers },
      body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
    });
    const text = await res.text();
    let data: any = text;
    try { data = JSON.parse(text); } catch {}
    return { status: res.status, data };
  };

  // lowdb keeps data in memory when NODE_ENV is "test": use real files, as in production
  const nodeEnv = process.env.NODE_ENV;
  beforeAll(() => { process.env.NODE_ENV = 'production'; });
  afterAll(() => { process.env.NODE_ENV = nodeEnv; });

  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keepon-'));
    const db = await createDb(path.join(dir, 'tasks.json'));
    const archivedb = await createDb(path.join(dir, 'archive.tasks.json'));
    server = createServer({ db, archivedb });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('serves the page', async () => {
    const res = await fetch(base + '/');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toContain('<title>keepOn</title>');
  });

  it('creates, lists and gets tasks sorted by priority', async () => {
    await call('POST', '/api/tasks', { title: 'Low', urgency: 1, importance: 1, estimatedTime: 10 });
    const created = await call('POST', '/api/tasks', { title: 'High', urgency: 9, importance: 9, estimatedTime: 5 });
    expect(created.status).toBe(200);
    expect(created.data.externalId).toBe(2);
    expect(created.data.priority).toBe(16.2);

    const list = await call('GET', '/api/tasks');
    expect(list.data.data.map((t: any) => t.title)).toEqual(['High', 'Low']);

    const one = await call('GET', '/api/tasks/1');
    expect(one.data.title).toBe('Low');
  });

  it('rejects invalid input with a 400 and a message', async () => {
    expect((await call('POST', '/api/tasks', { title: '  ' })).data.error).toMatch('title');
    const bad = await call('POST', '/api/tasks', { title: 'x', urgency: 11 });
    expect(bad.status).toBe(400);
    expect(bad.data.error).toMatch('Urgency');
    expect((await call('GET', '/api/tasks/9')).status).toBe(400);
  });

  it('refuses mutations that are not JSON', async () => {
    const res = await fetch(base + '/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'title=x',
    });
    expect(res.status).toBe(415);
  });

  it('starts, pauses, checks, blocks and deletes', async () => {
    await call('POST', '/api/tasks', { title: 'A' });
    await call('POST', '/api/tasks', { title: 'B' });

    expect((await call('POST', '/api/tasks/1/start')).data.status).toBe('in-progress');
    // Starting another task pauses the first one
    await call('POST', '/api/tasks/2/start');
    expect((await call('GET', '/api/tasks/1')).data.status).toBe('pending');

    expect((await call('PATCH', '/api/tasks/2', { status: 'pending' })).data.status).toBe('pending');
    expect((await call('POST', '/api/tasks/1/check')).data.status).toBe('done');
    expect((await call('POST', '/api/tasks/1/check')).data.status).toBe('pending');
    expect((await call('POST', '/api/tasks/2/block')).data.status).toBe('blocked');

    await call('DELETE', '/api/tasks/2');
    expect((await call('GET', '/api/tasks')).data.total).toBe(1);
  });

  it('updates fields and status, ignoring timestamps', async () => {
    await call('POST', '/api/tasks', { title: 'A' });
    const res = await call('PATCH', '/api/tasks/1', { title: 'Renamed', urgency: 8, status: 'done', completedAt: '2000-01-01' });
    expect(res.data.title).toBe('Renamed');
    expect(res.data.urgency).toBe(8);
    expect(res.data.status).toBe('done');
    expect(res.data.completedAt).not.toContain('2000');
    expect((await call('PATCH', '/api/tasks/1', { status: 'nope' })).data.error).toMatch('Status');
  });

  it('filters and pages the list', async () => {
    await call('POST', '/api/tasks', { title: 'A', urgency: 9 });
    await call('POST', '/api/tasks', { title: 'B', urgency: 5 });
    await call('POST', '/api/tasks', { title: 'C', urgency: 1 });
    await call('POST', '/api/tasks/1/block');
    const res = await call('GET', '/api/tasks?exclude=blocked&limit=1');
    expect(res.data.data.map((t: any) => t.title)).toEqual(['B']);
    expect(res.data.total).toBe(2);
    expect((await call('GET', '/api/tasks?exclude=nope')).status).toBe(400);
    expect((await call('GET', '/api/tasks?limit=-1')).status).toBe(400);
  });

  it('reindexes', async () => {
    await call('POST', '/api/tasks', { title: 'A' });
    await call('POST', '/api/tasks', { title: 'B' });
    await call('DELETE', '/api/tasks/1');
    const res = await call('POST', '/api/reindex');
    expect(res.data.data.map((t: any) => [t.title, t.externalId])).toEqual([['B', 1]]);
  });

  it('archives completed tasks', async () => {
    await call('POST', '/api/tasks', { title: 'A' });
    await call('POST', '/api/tasks', { title: 'B' });
    await call('POST', '/api/tasks/1/check');
    expect((await call('POST', '/api/clear')).data.archived).toBe(1);
    expect((await call('GET', '/api/tasks')).data.data.map((t: any) => t.title)).toEqual(['B']);
    const archive = JSON.parse(fs.readFileSync(path.join(dir, 'archive.tasks.json'), 'utf8'));
    expect(archive.tasks.map((t: any) => t.title)).toEqual(['A']);
  });

  it('sees tasks written to the file by the CLI while running', async () => {
    await call('POST', '/api/tasks', { title: 'From web' });
    // Another process (the CLI) adds a task to the same file
    const cliDb = await createDb(path.join(dir, 'tasks.json'));
    cliDb.data.tasks.push({ ...cliDb.data.tasks[0], _id: 'x', externalId: 2, title: 'From CLI' });
    cliDb.data.lastTaskId = 2;
    await cliDb.write();

    await call('POST', '/api/tasks', { title: 'From web again' });
    const titles = (await call('GET', '/api/tasks')).data.data.map((t: any) => t.title).sort();
    expect(titles).toEqual(['From CLI', 'From web', 'From web again']);
  });
});
