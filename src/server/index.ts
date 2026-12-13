import http from "http";
import fs from "fs";
import { fileURLToPath } from "url";
import { parseMinutes, parseRating, TaskApi } from "../tasks/taskApi.class.js";
import { IUpdateTask, TaskStatus } from "../types/task.interface.js";
import { IParams } from "../types/queryParams.interface.js";

const MAX_BODY_BYTES = 100 * 1024;
const INDEX_HTML = fileURLToPath(new URL("../../web/index.html", import.meta.url));

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface ServerDbs {
  db: any;
  archivedb: any;
}

/**
 * HTTP server for the web UI: serves the page and a JSON API on top of TaskApi.
 * The files are re-read before every request, so changes made with the CLI
 * while the server runs are never overwritten.
 */
export function createServer({ db, archivedb }: ServerDbs): http.Server {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
        return sendHtml(res);
      }
      if (!url.pathname.startsWith("/api/")) {
        throw new HttpError(404, "Not found");
      }
      // Mutations must be JSON: a cross-site form can't send that without a CORS preflight,
      // and this server answers none, so other websites can't change your tasks.
      if (req.method !== "GET" && !isJson(req)) {
        throw new HttpError(415, "Send requests with Content-Type: application/json");
      }
      const body = req.method === "GET" ? {} : await readJson(req);
      await db.read();
      await archivedb.read();
      const api = new TaskApi(db, archivedb);
      const result = await route(req.method ?? "GET", url, body, api);
      sendJson(res, 200, result);
    } catch (err) {
      // TaskApi throws plain Errors for bad input (unknown ID, bad rating...): those are 400s
      const status = err instanceof HttpError ? err.status : 400;
      if (!(err instanceof HttpError) && process.env.DEBUG) console.error(err);
      sendJson(res, status, { error: err.message });
    }
  });
}

async function route(method: string, url: URL, body: any, api: TaskApi): Promise<any> {
  const { pathname } = url;
  if (pathname === "/api/tasks") {
    if (method === "GET") return api.getAll(parseQuery(url.searchParams));
    if (method === "POST") {
      return api.create({
        title: parseTitle(body.title),
        description: parseDescription(body.description),
        urgency: parseRating("Urgency", String(body.urgency ?? 5)),
        importance: parseRating("Importance", String(body.importance ?? 5)),
        estimatedTime: parseMinutes(String(body.estimatedTime ?? 5)),
      });
    }
  }

  if (pathname === "/api/clear" && method === "POST") {
    return { archived: await api.clearCompleted() };
  }
  if (pathname === "/api/reindex" && method === "POST") {
    await api.reindex();
    return api.getAll({ limit: Infinity });
  }

  const match = pathname.match(/^\/api\/tasks\/([^/]+)(?:\/(start|check|block))?$/);
  if (match) {
    const [, id, action] = match;
    if (!action) {
      if (method === "GET") return api.get(id);
      if (method === "PATCH") return api.update(id, parseUpdate(body));
      if (method === "DELETE") return api.delete(id);
    } else if (method === "POST") {
      if (action === "start") return api.update(id, { status: TaskStatus.InProgress });
      if (action === "block") return api.update(id, { status: TaskStatus.Blocked });
      if (action === "check") {
        const task = await api.get(id);
        const status = task.status === TaskStatus.Done ? TaskStatus.Pending : TaskStatus.Done;
        return api.update(id, { status });
      }
    }
  }

  throw new HttpError(404, `No route for ${method} ${pathname}`);
}

function parseTitle(value: unknown): string {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title) throw new Error("A task needs a title.");
  return title;
}

function parseDescription(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new Error("Description must be text.");
  return value.trim();
}

const STATUSES = Object.values(TaskStatus) as string[];

function parseQuery(query: URLSearchParams): IParams {
  const params: IParams = { limit: Infinity };
  if (query.has("limit")) params.limit = parseCount("limit", query.get("limit"));
  if (query.has("offset")) params.offset = parseCount("offset", query.get("offset"));
  const exclude = query.get("exclude");
  if (exclude) {
    const statuses = exclude.split(",");
    statuses.forEach(parseStatus);
    params.statusExcludeFilter = statuses as TaskStatus[];
  }
  return params;
}

function parseCount(name: string, value: string): number {
  if (!/^\d+$/.test(value)) throw new Error(`${name} must be a whole number (got "${value}").`);
  return parseInt(value, 10);
}

function parseStatus(value: unknown): TaskStatus {
  if (typeof value !== "string" || !STATUSES.includes(value)) {
    throw new Error(`Status must be one of ${STATUSES.join(", ")} (got "${value}").`);
  }
  return value as TaskStatus;
}

/** Only the fields a person may edit; the server sets the timestamps */
function parseUpdate(body: any): IUpdateTask {
  const data: IUpdateTask = {};
  if (body.title !== undefined) data.title = parseTitle(body.title);
  if (body.description !== undefined) data.description = parseDescription(body.description);
  if (body.urgency !== undefined) data.urgency = parseRating("Urgency", String(body.urgency));
  if (body.importance !== undefined)
    data.importance = parseRating("Importance", String(body.importance));
  if (body.estimatedTime !== undefined)
    data.estimatedTime = parseMinutes(String(body.estimatedTime));
  if (body.status !== undefined) data.status = parseStatus(body.status);
  if (Object.keys(data).length === 0) {
    throw new Error("Nothing to update.");
  }
  return data;
}

function isJson(req: http.IncomingMessage): boolean {
  return (req.headers["content-type"] ?? "").split(";")[0].trim() === "application/json";
}

async function readJson(req: http.IncomingMessage): Promise<any> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, "Request body too large");
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error();
    }
    return parsed;
  } catch {
    throw new HttpError(400, "Body must be a JSON object");
  }
}

function sendJson(res: http.ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

function sendHtml(res: http.ServerResponse) {
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'",
  });
  fs.createReadStream(INDEX_HTML).pipe(res);
}
