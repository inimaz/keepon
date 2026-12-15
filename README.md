![KeepOn](https://raw.githubusercontent.com/inimaz/keepon/main/docs/media/keepOn-logo.png)

# keepOn

_Track your tasks and improve your time management with a simple cli._

![alt text](https://raw.githubusercontent.com/inimaz/keepon/main/docs/media/image.png)

# How it works

1. Add your tasks with the urgency, importance and estimated time in minutes
1. `keepOn` will prioritize those tasks base on your inputs and tell you which task to do next

   ![alt text](https://raw.githubusercontent.com/inimaz/keepon/main/docs/media/keepOn-createTask.gif)

# Install

```
npm install -g @inimaz/keepon
```

# Usage

See all commands with `k -h`

```sh
$ k -h
Usage: k [options] [command]

Options:
  -h, --help                                                                     display help for command

Commands:
  show [options]                                                                 Show all tasks
  block <id>                                                                     Set the status of a task to blocked
  check <id>                                                                     Check/uncheck task
  clear                                                                          Archive all completed tasks
  create [options] <title> [description] [urgency] [importance] [estimatedTime]  Create a new task
  get <id>                                                                       Get all info of a task
  start <id>                                                                     Start a task
  update [options] <id>                                                          Update a task
  delete <id>                                                                    Delete a task
  agenda|a                                                                       Show the agenda of today as if you had to do all the tasks today
  now                                                                            Show the task in progress, or the next one to start
  serve [options]                                                                Serve the web UI and its API, to use keepOn from a browser
  reindex                                                                        Reindex tasks so that their IDs go from 1 to N
  help [command]                                                                 display help for command
```

If no command is passed, by default it will show the dashboard (`k show` command). It lists the first 10 tasks; use `k show --all` to see all of them.
![alt text](https://raw.githubusercontent.com/inimaz/keepon/main/docs/media/keepOn-show.gif)

# Use it from a browser

`k serve` starts a web UI and a JSON API on the same tasks as the CLI. The page works on phones too: create, edit, start, pause, check, block, delete and archive tasks. The Matrix tab places your tasks by urgency and importance (Eisenhower matrix), with bigger dots for longer tasks. Press `?` on the page to see its keyboard shortcuts.

```sh
k serve                         # http://127.0.0.1:3000, this machine only
k serve --host 0.0.0.0 -p 8080  # reachable from other devices on your network
```

The server has no login: only expose it on a network you trust.

Tasks are stored in `~/.keepon`. Set `KEEPON_DIR` to store them somewhere else.

## Run the server with Docker

```sh
docker compose -f docker/compose.yaml up -d   # http://127.0.0.1:8001, tasks in docker/data
```

## Point the CLI at a server

Set `KEEPON_SERVER` and every `k` command works on the server's tasks instead of the local files, so the CLI and the browser share one list:

```sh
export KEEPON_SERVER=https://myserver.example.com
k show
```

# How the priority is calculated

The priority gives the order in the dashboard. It is calculated based on the urgency, the estimated time and importance of the task. The formula is:

```
priority = urgency * importance / estimatedTime
```

Urgency and importance go from 1 to 10.

# Inspired by

- [Taskbook](https://github.com/klaudiosinani/taskbook)
