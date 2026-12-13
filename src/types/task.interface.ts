import type { IParams } from "./queryParams.interface.js";

export interface ITask {
  _id: string;
  externalId: number;
  title: string;
  description: string;
  status: TaskStatus;
  userId?: string;
  estimatedTime: number;
  importance: number;
  urgency: number;
  priority: number;
  labels: string[];
  dueDate?: Date;
  createdAt: Date;
  updatedAt: Date;
  startedAt?: Date; // Date when it was set to in progress
  completedAt?: Date; // Date when it was set to done
  timeSpent: number; // Accumulated time in milliseconds
  lastStartedAt?: Date; // Date when the current session began
}
export enum TaskStatus {
  Pending = "pending",
  InProgress = "in-progress",
  Blocked = "blocked",
  Done = "done",
}

export interface ICreateTask {
  title: string;
  description: string;
  estimatedTime: number;
  importance: number;
  urgency: number;
  labels?: string[];
  dueDate?: Date;
}
export interface IUpdateTask {
  title?: string;
  description?: string;
  estimatedTime?: number;
  importance?: number;
  urgency?: number;
  labels?: string[];
  dueDate?: Date;
  completed?: boolean;
  status?: TaskStatus;
  startedAt?: Date;
  completedAt?: Date;
}

export interface ITaskPage {
  data: ITask[];
  total: number;
  limit: number;
  offset: number;
}

/** What the CLI needs from a task store: the local file (TaskApi) or a server (RemoteTaskApi) */
export interface ITaskApi {
  get(id: string): Promise<ITask>;
  getAll(params?: IParams): Promise<ITaskPage>;
  create(data: ICreateTask): Promise<ITask>;
  update(id: string, data: IUpdateTask): Promise<ITask>;
  delete(id: string): Promise<ITask>;
  /** Move completed tasks to the archive; returns how many were moved */
  clearCompleted(): Promise<number>;
  /** Renumber tasks 1..N in priority order */
  reindex(): Promise<void>;
}
