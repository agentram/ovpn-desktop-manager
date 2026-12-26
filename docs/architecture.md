# Architecture

Desk is a user interface for XrayKeeper Core. It does not have its own copy of the server logic.

```mermaid
flowchart LR
  subgraph app["XrayKeeper Desk"]
    ui["React interface<br/>apps/desktop/frontend"]
    host["Go host, Wails 3<br/>apps/desktop, internal/desktop"]
    worker["xraykeeper-worker<br/>pinned XrayKeeper Core"]
  end
  state[("~/.xraykeeper<br/>state, plans, journal")]
  server["Servers"]
  cli["xraykeeper command"]
  ui -->|typed bridge| host
  host -->|"JSON lines over stdio"| worker
  worker --- state
  cli --- state
  worker -->|SSH| server
```

| Part | Responsibility |
| --- | --- |
| React interface | Screens and state of the view. It never opens the database, runs a shell or sees private keys. |
| Go host | Starts the bundled worker by its full path, checks its hash and version, and passes a small set of typed calls. It also makes and restores [copies of the workspace](#copies-of-the-workspace). |
| Worker | Owns the state, SSH and every change. It is the same program as the `xraykeeper` command, started with `xraykeeper machine --stdio --protocol 1`. |

## One source for Core

`XRAYKEEPER_CORE_COMMIT` pins a commit of the public [Core repository](https://github.com/agentram/xraykeeper). `scripts/prepare_core.py` checks it out into the ignored `.build/core` folder and adds the application source from this repository. The worker and the server files inside one build therefore always come from the same Core version.

## How a change is made

```mermaid
sequenceDiagram
  participant U as Interface
  participant W as Worker
  participant S as Server
  U->>W: plan
  W-->>U: affected servers and settings
  U->>W: start the reviewed plan
  W->>W: write the journal, take locks
  W->>S: apply and verify over SSH
  W-->>U: steps and result for each server
```

- The interface can start only a plan that the worker has stored. It cannot change the parameters after the review.
- If the state changes after the review, the plan is refused and must be made again.
- Desk and the command line use the same locks, so they cannot change the same data at once.
- After a lost connection the result is **uncertain**. The worker compares the server with the plan before it continues. It does not assume success.

## Copies of the workspace

`internal/desktop/copies.go` runs two commands of the bundled worker, `workspace export` and `workspace import`, after the same check of its hash.

- The password goes to the command through its standard input. It is never in arguments, in the journal or in a log. If the person wants it, the password is saved in the keychain of the system (macOS Keychain, Windows Credential Manager, Secret Service on Linux) and nowhere else.
- An import needs the workspace for itself. Desk stops its worker first and starts it again afterwards, also after a failure.
- The folder, the period and the number of copies are in `copies-<id>.json` in the settings folder of the app. They are not in the workspace, because they belong to this computer.
- A failed automatic copy is tried again after some hours, not at once. This holds in memory too, when the settings cannot be saved.
- Settings that cannot be read are never replaced without a choice of the person. The old file stays next to the new one as `.unreadable`.
- Two running Desks with one workspace use a lock file, so a due copy is made once.
- A restore that has begun is not stopped when Desk quits. Desk refuses to close until the end.
- The host reads a few facts from the database, read-only: the number of servers and users, the time of the last copy, whether subscriptions wait after a restore, and which servers deliver them. It reads no keys. During a restore it does not open the database.
- Before an operation that sends subscriptions the host checks whether they wait. It refuses the operation unless the page says that the person compared the list of users. A database that cannot be read counts as "they wait".

## Decisions that the code follows

- **Wails 3 instead of Electron or Tauri.** Core is written in Go. A Go host and the system's web view fit it without a second runtime or language.
- **A separate worker process instead of a linked library.** The interface and the command line run exactly the same handlers, and a crash of one does not damage the other. Desk reads the text output of a command only where Core has no structured result yet: deploy settings, the comparison with a changed server, certificates, and the notes of a failed deploy. When Desk does not understand such a text, it says so or shows it as it is.
- **The catalog of actions comes from the worker.** A new Core command appears in **Settings → Advanced settings** without new code in Desk. Frequent actions have their own controls.
- **A running service is not proof of access.** Service state, a real connection check and a person's presence are shown separately. No result means "unknown", and an old result means "out of date", never "healthy".
- **Check tools stay outside the app.** Desk downloads Xray Checker and Xray Knife in fixed versions, verifies checksums and gives them only temporary client profiles.
- **Secrets are shown only on request.** Links and codes are not written to the journal or to logs.
- **No telemetry.** Desk sends nothing to the project.
