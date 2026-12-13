import { TaskApi } from "./taskApi.class.js";
import { RemoteTaskApi } from "./remoteTaskApi.class.js";
import createDb from "../db.js";
import {
  ICreateTask,
  ITask,
  ITaskApi,
  IUpdateTask,
  TaskStatus,
} from "../types/task.interface.js";
import { IParams } from "../types/queryParams.interface.js";
import render from "../render/index.js";
import fs from "fs";
import os from "os";
import path from "path";

/** Where tasks are stored: $KEEPON_DIR, or ~/.keepon */
export const dataDir = (): string =>
  process.env.KEEPON_DIR || path.join(os.homedir(), ".keepon");

/** URL of a keepOn server to use instead of the local files, if set */
export const remoteServer = (): string | undefined => process.env.KEEPON_SERVER || undefined;

export default class TaskCommands {
  archivedb: any;
  db: any;
  taskAPi: ITaskApi;
  constructor() {}

  async setUpConfig(): Promise<void> {
    if (remoteServer()) {
      this.taskAPi = new RemoteTaskApi(remoteServer());
      return;
    }
    const dirPath = dataDir();
    fs.mkdirSync(dirPath, { recursive: true });
    // Create the db
    this.db = await createDb(path.join(dirPath, "tasks.json"));
    // Create the archive db
    this.archivedb = await createDb(path.join(dirPath, "archive.tasks.json"));
    this.taskAPi = new TaskApi(this.db, this.archivedb);
  }

  async showTasksDashboard(
    hideBlockedTasks: boolean = false,
    showAll: boolean = false
  ): Promise<void> {
    let query: IParams = { limit: showAll ? Infinity : 10 };
    if (hideBlockedTasks) {
      query = { ...query, statusExcludeFilter: [TaskStatus.Blocked] };
    }
    // Get all tasks
    const tasks = await this.taskAPi.getAll(query);

    // Render the response
    render.displayTaskDashboard(tasks);
  }
  async createTask(task: ICreateTask): Promise<void> {
    const taskCreated = await this.taskAPi.create(task);

    render.successCreate(String(taskCreated.externalId));
  }
  async getTask(id: string): Promise<void> {
    const task = await this.taskAPi.get(id);

    render.successGet(task);
  }
  async updateTask(id: string, data: IUpdateTask): Promise<void> {
    const task = await this.taskAPi.update(id, data);

    render.successEdit(String(task.externalId));
  }
  async setStatusInProgress(id: string) {
    const task = await this.taskAPi.update(id, {
      status: TaskStatus.InProgress,
      startedAt: new Date(),
    });
    render.successEdit(String(task.externalId));
  }
  async setStatusBlocked(id: string) {
    const task = await this.taskAPi.update(id, {
      status: TaskStatus.Blocked,
    });
    render.successEdit(String(task.externalId));
  }
  /**
   *
   * @param id
   */
  async checkStatus(id: string) {
    const originaltask: ITask = await this.taskAPi.get(id);
    let status;
    if (originaltask.status === TaskStatus.Done) {
      status = TaskStatus.Pending;
    } else {
      status = TaskStatus.Done;
    }
    const task = await this.taskAPi.update(id, {
      status,
    });
    render.successEdit(String(task.externalId));
  }
  /**
   * Archive all tasks that have been completed
   */
  async clearCompletedTasks() {
    await this.taskAPi.clearCompleted();
  }
  /**
   * Reindex tasks so that their IDs go from 1 to N
   */
  async reindexTasks() {
    await this.taskAPi.reindex();
  }

  /**
   * Show the agenda dashboard
   */
  async showAgendaDashboard(): Promise<void> {
    // Get all tasks
    const tasks = await this.taskAPi.getAll({
      statusExcludeFilter: [TaskStatus.Blocked, TaskStatus.Done],
      limit: Infinity,
    });

    // Render the response
    render.displayAgendaDashboard(tasks.data);
  }
  /**
   * Show the task in progress, or the next one to start
   */
  async showNow(): Promise<void> {
    const { data } = await this.taskAPi.getAll({
      statusExcludeFilter: [TaskStatus.Blocked, TaskStatus.Done],
      limit: Infinity, // the task in progress may rank below the first page
    });
    const current = data.find((t) => t.status === TaskStatus.InProgress);
    render.displayNow(current, current ? undefined : data[0]);
  }
  async deleteTask(id: string): Promise<void> {
    await this.taskAPi.delete(id);
    render.successDelete(id);
  }
}
