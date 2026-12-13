import { IParams } from "../types/queryParams.interface.js";
import {
  ICreateTask,
  ITask,
  ITaskApi,
  ITaskPage,
  IUpdateTask,
} from "../types/task.interface.js";

/**
 * Task store on a keepOn server (k serve), used when KEEPON_SERVER is set.
 * Same methods as TaskApi, so the CLI commands don't know the difference.
 */
export class RemoteTaskApi implements ITaskApi {
  baseUrl: string;

  constructor(baseUrl: string) {
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new Error(`KEEPON_SERVER must be a URL such as https://myserver:8443 (got "${baseUrl}").`);
    }
    this.baseUrl = url.toString().replace(/\/+$/, "");
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.baseUrl + path, {
        method,
        headers: method === "GET" ? {} : { "Content-Type": "application/json" },
        body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
        signal: AbortSignal.timeout(15000),
      });
    } catch (err) {
      const reason = err.cause?.code ?? err.cause?.message ?? err.message;
      throw new Error(`Can't reach the keepOn server at ${this.baseUrl} (${reason}).`);
    }
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error ?? `The keepOn server answered ${res.status}.`);
    }
    return data;
  }

  get(id: string): Promise<ITask> {
    return this.request("GET", `/api/tasks/${encodeURIComponent(id)}`);
  }

  async getAll(params: IParams = {}): Promise<ITaskPage> {
    const query = new URLSearchParams();
    if (params.limit !== undefined && Number.isFinite(params.limit)) {
      query.set("limit", String(params.limit));
    }
    if (params.offset) query.set("offset", String(params.offset));
    if (params.statusExcludeFilter?.length) {
      query.set("exclude", params.statusExcludeFilter.join(","));
    }
    const qs = query.toString();
    const page = await this.request<ITaskPage>("GET", `/api/tasks${qs ? `?${qs}` : ""}`);
    // JSON has no Infinity: the server sends null for "no limit"
    return { ...page, limit: page.limit ?? Infinity };
  }

  create(data: ICreateTask): Promise<ITask> {
    return this.request("POST", "/api/tasks", data);
  }

  update(id: string, data: IUpdateTask): Promise<ITask> {
    // The server sets the timestamps itself
    const { startedAt, completedAt, ...rest } = data;
    return this.request("PATCH", `/api/tasks/${encodeURIComponent(id)}`, rest);
  }

  delete(id: string): Promise<ITask> {
    return this.request("DELETE", `/api/tasks/${encodeURIComponent(id)}`);
  }

  async clearCompleted(): Promise<number> {
    const { archived } = await this.request<{ archived: number }>("POST", "/api/clear");
    return archived;
  }

  async reindex(): Promise<void> {
    await this.request("POST", "/api/reindex");
  }
}
