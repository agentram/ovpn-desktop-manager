# Changelog

## 0.17.0

Embeds Core 2.3.0. Nothing changes for a server until you turn a new connection method on. Update Desk and the
command line on every computer together.

- **Connection methods of a server.** The list says what each method is for, its port, which apps can use it and
  how much traffic it carried. New are XHTTP + REALITY, Hysteria2 and XHTTP + TLS (#21).
- **Turn a method on or off, or make it the default,** in one dialog. It shows first which links stop working,
  which ports must be open and what is missing, then saves and deploys. After a failed deploy you can try again or
  take the change back, and Desk says when a server may still differ (#21).
- **Check all methods** as one of your people and see which work, the delay and the speed (#21).
- After a new method was turned on, older versions of Desk and the command line cannot open the workspace.
- An invitation with a Hysteria2 link names an app that can use it.
- Search shows `Ctrl K` on Windows and Linux.

## 0.16.0

Embeds Core 2.2.0. Update Desk and the command line on every computer together, then deploy each server again.

- **Copy of the workspace.** Desk writes one encrypted file with your servers, users, keys and subscriptions to
  a folder that you choose, with one click or by itself every day, week or month while it is open. The password
  can be saved only in the keychain of the system. Overview reminds you when there is no recent copy (#14).
- **Restore a workspace** on the first screen brings a copy to a new computer and lists what is left to do.
  Subscriptions wait until you have compared the list of users, and a deploy that would send them asks for it
  too. Desk does not close during a restore (#14).
- Subscriptions can show a support contact, your web page and an announcement.
- When a server was changed from another computer, Desk explains it and shows who would lose or get access
  before you go on.
- Deploy settings and the TLS certificate of a server are in Desk. Secrets are still set in the terminal.
- A deploy that did not work says that the server is back on its backup and which changes wait. A red box warns
  when removed people can have access again.
- Desk shows every warning and note of an operation, also from the steps of the server wizard.
- A workspace that was restored from a copy does not open in Desk 0.15.0 and earlier.

## 0.15.0

- OVPN Desk is now XrayKeeper Desk, with a new icon. It opens the workspace `~/.xraykeeper`; [move from OVPN](https://github.com/agentram/xraykeeper/blob/main/docs/upgrades.md) once before you start it. Language and theme start with their defaults (#16).
- A new server needs no SSH key of yours: the wizard takes the password for one login, installs a key and forgets the password. The domain is optional, and problems found on the server are listed with what to do (#12).
- After the installation the wizard goes on to the first person. The panel with the QR code can check the connection (#12).
- **Copy invitation** gives a ready message in English, Russian or Chinese: the app, the access, three steps and a warning (#13).
- Embed Core 2.1.0.

## 0.14.12

- Embed Core 1.24.0 (`OVPN_CORE_COMMIT` 27f8537). Core 1.24.0 changes how user changes are saved in the workspace that Desk shares with the command line: a change is saved for all servers at once and finished later on a server that was down.
- New actions for a server: take it out of use and back, list its backups, check and suggest a REALITY target. Errors about a newer workspace and a server that is not ready are explained in English, Russian and Chinese.

## 0.14.11

- This is the first release with ready-made packages for macOS, Windows and Linux. The application is the same as 0.14.9.
- The license notices in `third-party/` include the texts that some libraries keep in their subfolders. A build stops when a component is under the GPL or the AGPL.

## 0.14.10

- Ready-made packages for macOS (Apple silicon and Intel), Windows and Linux are on the [Releases page](https://github.com/agentram/ovpn-desktop-manager/releases), with checksums. They are not signed with a publisher certificate, and the macOS app is not notarized. [Installation](https://github.com/agentram/ovpn-desktop-manager/blob/main/docs/install.md#download) explains how to check and open them. The application does not change.

## 0.14.9

- Embed Core 1.23.0 (`OVPN_CORE_COMMIT` 77384be). Core 1.23.0 makes server installation work on Windows.

## 0.14.8

- For maintainers: a Release workflow builds the packages for macOS (Apple silicon and Intel), Windows and Linux and leaves them in a draft release with checksums. The application does not change.

## 0.14.7

- Embed Core 1.22.0 (`OVPN_CORE_COMMIT` f27e9ce). Desk and the command line share the same workspace, and an older Desk can save the previous Xray format. Core 1.22.0 also brings Xray 26.12.22.

## 0.14.6

- Update the build tools and libraries: TypeScript 7.1.2, Vite 8.4.5, Playwright 1.66.1, `golang.org/x/crypto` 0.62.0 and the vulnerability scanners. The application behaves as before and embeds the same Core.

## 0.14.5

- When access is ready, the QR code and the link come first and are on screen. The progress log is folded and stands with the list of servers below them.
- In the browser demo a new server has a flag and starts with REALITY only, as the wizard says.

## 0.14.4

- The browser demo carries the license notices of the libraries in it (`licenses.md`). The application does not change.

## 0.14.3

- The browser demo offers `root` as the SSH user, not the account of the computer that recorded its list of actions. A test keeps such values out. The application does not change.

## 0.14.2

- Rewrite the README and the documentation for new users: installation for each system, first steps, a user guide with current screenshots, and troubleshooting. Add a documentation index and an architecture page with the decisions behind the code. Remove the old design plans and the prototype. The application does not change.
- Release the source code under the Apache License 2.0, the same as OVPN Core, in place of the non-commercial license. Third-party components keep their own licenses.
- Packages carry the license notices of the software compiled into Desk, its worker and the server runtime in `third-party/`.
- Add a browser demo: the same interface with made-up servers and users, as static files for the project site (`npm run build:demo`). The page sends nothing.

## 0.14.1

- Overview counts the days left until access ends as the Users screen does, and says "today" and "1 day".
- Progress bars keep their color on every platform. Thin bars could be gray in Chromium-based web views.

## 0.14.0

- Servers show the flag of their country in the server list, the overview, the server panel, high availability and subscriptions. Windows has no flag emoji, so it shows the country code. Core 1.21.0 detects the country on the first deploy; **Set server country** corrects it.
- Embed Core 1.21.0.
- Add the Trivy scan that Core runs: monthly and by hand while the repository is private, for every change once it is public.

## 0.13.2

- Use fewer GitHub Actions minutes: the scheduled package build runs monthly instead of weekly, and `scripts/check_local.sh` vets the Windows code, including the tests of the pinned Core that the Windows package job runs. A failed artifact upload no longer fails a package run. The application does not change.

## 0.13.1

- Embed Core 1.20.2 (`OVPN_CORE_COMMIT` aef0e8d). Build the Windows package again: the Core 1.20.1 tests did not compile on Windows.

## 0.13.0

- An operation's panel names what happens right now inside its step, on which server and for how long, next to **Step n of m**: "Backing up the server on helsinki · 0:06". It reads Core's in-step events (Core 1.20, `operations.progress`) and names each kind in English, Russian and Chinese: the server lock, both backups, adding or removing the user, saving the configuration, access rules, traffic limits, traffic reset, subscriptions, notifications and the final check. A retry names its attempt. The top-bar list of running operations shows the same line.
- With a worker that sends no in-step events, the panel names the step as before.

## 0.12.1

- Embed Core 1.20.1 (`OVPN_CORE_COMMIT` 888c9ce). Use one SSH connection per server and report step progress; keep the data directory unchanged under --dry-run.
- The local journeys' fake servers accept Core 1.20's config install, which sends the config on the SSH session's input and checks and renames it in one command, and its `-O exit` for shared connections. Creating a user failed on them before.

## 0.12.0

- A running operation no longer looks frozen. Its panel names the server and step it is on, shows **Step n of m**, the time it has been running and a slim bar that fills by step and phase, so a single-server change moves too. **Progress** logs each step change Desk sees, timed from the start. Core does not report progress inside a step yet (agentram/ovpn#108).
- **Continue in background** closes the panel while the operation goes on. The full-width **Latest operation** banner is gone: a small indicator in the top bar follows running operations and expands to their progress, and a notification reports the end of an operation whose panel is closed.
- An operation's end is reported once: in its panel while the panel is open, otherwise as a notification. A server check started from a server's panel, a server setup that ended in its wizard, and an operation whose panel was replaced by another (from the command palette) were reported twice or not at all. When there are too many notifications, successes leave before failures.
- The top-bar indicator's list closes like a menu (Escape or a click elsewhere) and counts steps as **Steps: 1 / 2** in every language.
- A queued operation reads **waiting** until it starts, and its log shows the wait and then the start, before the steps seen with it. Steps seen by a late poll are not timed after the operation's end. Desk keeps the logs of the last 100 operations.
- A review of every main screen of the native app in English and Russian, at the default and the smallest window size, fixed:
  - The **Users** table no longer pushes **Access ends** and **Details** past the window edge; its cells wrap, and access states wrap between words in Russian too.
  - The Overview had a large empty area under **Setup**: **Recent activity** now sits under it, and **Needs attention** shows four items with a link to the rest.
  - Server counts use the plural form of each language ("1 server", "1 сервер"); "In 1 day" and "Not set up on 1 assigned server" too.
  - The server panel called its connection check results **Connection methods**, like the section above them; they are **Connection checks** now. The next check time sits under the last one, so the table fits the panel, and states such as **Connection failed** no longer break mid-word.
  - The sidebar no longer shows a "Current status" line that stood for nothing.
  - In a change's review, **Servers affected** lists each server on the left with its dot, not pushed to the right edge.
  - A running operation's panel no longer repeats its state under the heading, and its log says **Started** once.
  - The confirmation field of a destructive change takes the focus, so it is not left under the panel's buttons.
  - The panel opened by **Create and share** is named **Create and share**, not **Add user**, and in Russian and Chinese it no longer shows Core's English description under the title (that stays in the CLI help).
  - Activity keeps its row actions, such as **View result**, on one line in every language.
- The fake nodes of the tests can be made slow, and a journey deletes a user on two slow servers: it checks the step, elapsed time and log in the panel, continues in the background, and waits for the indicator and the notification.

## 0.11.3

- The Overview replaces the **Recent changes** list with **Recent activity**: the three newest operations, one line each with their state and start time, and a link to all activity. Setup, attention and usage keep most of the screen.

## 0.11.2

- Activity no longer offers **Continue after checking state** for a user create that failed with `APPLY_UNVERIFIED` (agentram/ovpn#105): that job created no user, and Core 1.19.1 asks to create the user again. The row says so and offers **Create again**.
- A failed operation can be dismissed from Activity. Dismissed operations leave **Needs attention**, are kept on this computer, and can be restored from **Dismissed**.
- Activity rows are compact: the start time sits under the operation name, each server's step fits on one line, and the actions stay inside the window at narrow widths.

## 0.11.1

- The setup map draws every line in the colour of its legend entry: a working direct server is green, not blue, like a working HA backend. The legend also names **partly working**, and a server with no result yet is drawn as idle. The operator journeys compare the colour of every drawn line with its legend sample.

## 0.11.0

- The Overview shows **Usage by connection method**: today's traffic (UTC day) and the total per server and connection method, with accepted and blocked connections and active users, from the per-profile report of Core 1.19.0. Servers whose agent does not report it yet, servers that did not answer, and servers with connection diagnostics off are named.
- The fake nodes of the tests report usage per profile, and the operator journeys check the panel with the worker.

## 0.10.9

- Add a regression check for Create and share. The **Desk worker operations** job creates a user with a one-time code and one with a link through the pinned worker, against fake nodes and a local HTTPS delivery origin; Desk 0.10.7 failed both with `APPLY_UNVERIFIED`. The operator journeys create a user from the panel through the worker and share its access.

## 0.10.8

- Embed Core 1.19.1 (`OVPN_CORE_COMMIT` e19b027). User create fails on 1.18.5 (agentram/ovpn#105).

## 0.10.7

- Embed Core 1.18.5 (`OVPN_CORE_COMMIT` 1bfbc89). Core 1.18.4 asks to upgrade Desk together with Core: Desk now records which HA backends each entry routes to when it deploys.
- Turning subscription delivery off asks for a destructive confirmation, because it removes the subscription files from the server at once.
- An issued subscription shows only the short summary next to the QR image, without a terminal QR code in the text.
- The operations journal no longer keeps credentials passed with an operation or the servers' private keys.

## 0.10.6

- Embed Core 1.18.2 (`OVPN_CORE_COMMIT` 8704e96). Servers whose SSH login is slow no longer show "Agent status unavailable" without traffic data.
- Build with Go 1.27.5 for GO-2026-7052; Core and Desk update `golang.org/x/net` to 0.64.0 for GO-2026-7051 and `golang.org/x/crypto` to 0.60.0.

## 0.10.5

- Embed Core 1.18.1 (`OVPN_CORE_COMMIT` 8754ed5). It behaves the same as 1.18.0.

## 0.10.4

- Diagnose on the Overview checks the server at once. Since 0.4.0 it failed with `INVALID_PARAMS` for every server.

## 0.10.3

- When a subscription has no ready profiles, the message now also names the user's access: disabled, expired or over the traffic limit. Before, it only advised enabling server publishing.

## 0.10.2

- Embed Core 1.18.0 (`OVPN_CORE_COMMIT` 0a14630). Desk now publishes the access status (expiry, quota and usage) with managed subscriptions, and takes a server that blocks the user by quota out of that user's subscription until traffic frees up. Screens, links and setup codes do not change.
- Apply the delivery server once so it sends the status to clients. The first refresh copies the subscriptions there once.
- Update Desk and the CLI together when both use one workspace. An earlier Desk removes the status or leaves it out of date, and lists quota-blocked servers again.

## 0.10.1

- Desk packages built by Actions are kept for 3 days instead of 30.

## 0.10.0

- Activity groups operations by day (Today, Yesterday, then dates) and filters them: All, Needs attention, Changes, Checks, each with a count. Per-server step results stay on each row.
- Settings no longer embed the raw action catalog. Advanced settings point to search (⌘K or Ctrl+K), which opens from there and finds every action.

## 0.9.0

- The server panel has a Monitoring section. Check reads the monitoring stack status over SSH, only when asked. Desk keeps the last result per server with its time.
- The result says whether monitoring runs, runs partly (with the services that are down) or is off, and whether Telegram alerts are set up. Without a bot token the stack runs and the bot stays off.
- After a check the section offers the next step: turn monitoring on, set up Telegram alerts, or stop monitoring. Unhealthy, paused and restarting services count as down.
- Telegram setup explains what it needs and that it redeploys the server. The bot token goes to the server; Desk keeps it only in its encrypted operation journal. Setup is not offered for servers in an HA pool or with unapplied changes, because it redeploys the server on its own.

## 0.8.0

- Users: a Subscriptions panel shows whether subscriptions are off, waiting for Apply, or served, and from which server. A delivery server last deployed by an older version is shown as unconfirmed and offers Apply once.
- Setting up lists every server that could serve subscriptions. A server is offered only if it is standalone, has a domain and has TLS on. Other servers show why they cannot: disabled, HA entry, in an HA pool, no domain, no TLS. When none qualifies, the panel explains the two ways forward: turn on TLS on a server with a domain, or use an external delivery service.
- Each server can be offered in subscriptions or taken out, with Apply when the change waits for a deploy. The panel warns that taking a server out removes its profiles from every subscription, and that taking out the last one leaves subscriptions empty. For HA, the panel suggests offering the entry server.
- Stop serving explains that subscription links and unused setup codes stop working at once, while profiles already imported keep working.
- Once delivery is confirmed by a deploy and at least one server is offered, Create and share creates a subscription (link or setup code with QR). Direct access stays available next to it.

## 0.7.0

- The server panel shows all four connection methods (REALITY, TLS, Encrypted XHTTP, Plain XHTTP), with which one is the default and which are on.
- Each method offers only the changes Core accepts:
  - REALITY and TLS share port 443, so one replaces the other instead of being added next to it;
  - the default method cannot be turned off until another one is the default;
  - TLS needs a domain;
  - servers in an HA pool keep REALITY;
  - a subscription delivery server keeps TLS.
- Methods that need preparation outside Desk say so before they are turned on: DNS, port 80 and a certificate for TLS; port 13180 for Encrypted XHTTP. Plain XHTTP is marked as unencrypted, for emergencies only.
- When saved changes are not applied yet, the panel offers Apply. For a server in a pool, Apply runs through its entry.

## 0.6.0

- Servers: an HA entry server and its backends are shown together as a pool, with how many servers accept traffic. Backends taken out of the pool are dashed.
- Each server card shows its state, traffic in the last 30 days, agent version and connection methods. It also notes when OVPN is not installed yet, when saved changes wait to be applied, and when subscriptions are delivered from it.
- Install and Apply on a card follow the pool: a server in a pool is applied through its entry, and while an entry has unapplied changes a server outside the pool waits for the entry first. This keeps the entry from sending traffic to a server that no longer accepts pool connections.
- An Add server card sits next to the servers.
- Adding a server takes two steps:
  - address, domain and SSH;
  - then compare the host key and install, in one action. A rejected SSH key still stops before installing and can be fixed without saving the server again.
- A new standalone server can join an existing HA pool. The setup lists the servers the pool apply also updates. After installing, the server is attached and the pool is applied backend first.

## 0.5.0

- Users: filters for All, Online, Needs attention and Disabled with counts, combined with the search. Needs attention covers failing or partial access, 10% or less of a traffic limit left and access ending within 7 days. Presence counts only while automatic checks run.
- A new Access ends column shows the days left, Ends today, Ended or No end date, and the date.
- Create and share: the main button on Users creates the user and then opens its access to share in the same place. With one enabled server, or one HA entry server, the link opens right away; otherwise Desk asks which server to use. Create subscription stays next to it when the worker supports it.
- The create form offers one-click traffic limits (server default, 50, 100, 300 GB) and access ends (no end date, 1 month, 3 months, 1 year).
- Panels (details, actions, the server wizard) open from the right, so the list behind them stays visible.
- A user created a moment ago stays selected in the next action even before the user list refreshes.

## 0.4.1

- Embed Core 1.17.0 (`OVPN_CORE_COMMIT` a6168cd). The server inventory now reports whether a server has a domain name (without returning it), whether it delivers subscriptions, its managed-subscription state (`off`, `pending`, `published`), the last deploy time and whether saved settings wait for a deploy (`never`, `unknown`, `current`, `pending`). Screens start using these in the next releases; a journey checks that the embedded worker sends them and never sends addresses.

## 0.4.0

- The Overview opens with one answer: access works, works with issues, has a problem, is being checked, or is not checked because automatic checks are off. It names the servers behind an issue and counts users whose checks fail. A server turns the answer red only after a confirmed failure; an unreachable agent or a degraded HA pool is an issue.
- Next to it: users online now, traffic in the last 30 days and users with access.
- A setup map shows users, HA entry servers with their backends (out-of-pool backends dashed) and servers reached directly, coloured by their latest checked state. Select a server on the map to open it.
- Needs attention lists failed or degraded servers with a Diagnose button, users not set up on every assigned server, users whose checks fail, users with 10% or less of their traffic limit left (Change limit) and users whose access ends within 7 days (Extend).
- The automatic checks switch moved into the Overview header; quick actions and recent changes stay below.

## 0.3.0

- New look: a blue-black palette with a cobalt accent in the dark theme (the default) and a matching light theme. Green, amber and red are used only for state.
- Press Cmd+K (Ctrl+K on Windows and Linux) or Search in the top bar to open any screen or action by name.
- Navigation and the top bar use one set of line icons instead of text symbols, focus is always visible, and animations are off when the system asks to reduce motion.

## 0.2.4

- Embed Core 1.16.2 (`OVPN_CORE_COMMIT` 8e968fd): after Desk restarts, automatic checks keep results that are still fresh instead of checking every connection again, and a failed check is repeated once before it is reported. The operator journey for automatic checks waits for that repeat.

## 0.2.3

- While the window is hidden, Desk reads only the check status, which keeps automatic checks running; operations, history and inventory are read again when the window is shown.
- Remove the unused first-generation screens, keep every interface string in one place with a test that each exists in English, Russian and Chinese, and split the screens into separate files. No visible changes.

## 0.2.2

- While automatic checks are still running after Desk starts, users show "Checking…" instead of "Some connections need attention", and the Overview shows the progress of the check. Attention is raised only for a measured failure.
- A failed read of the worker is retried once before Desk shows an error, so a single slow or early read no longer shows a warning.

## 0.2.1

- Embed Core 1.16.1 (`OVPN_CORE_COMMIT` e1868c5): removing or cleaning up the server that delivers subscriptions is refused until delivery is turned off, and a server restore keeps the last verified profiles in subscriptions.
- Show a clear message when a server change is refused because the server delivers subscriptions.

## 0.2.0

- Embed Core 1.16.0 (`OVPN_CORE_COMMIT` 5cfd177). Subscriptions that Desk refreshes list profiles in client order (REALITY, TLS, Encrypted XHTTP, Plain XHTTP) with readable names, matching the 1.16.0 CLI. The worker also adds `server set-host`, `server remove`, `server delivery` and the `doctor` delivery check.
- Label the `vless-xhttp-plain` profile "Plain XHTTP", as Core does.

## 0.1.8

- Keep Go and npm caches on `main`: the Linux and Windows package jobs run there when a cache key input changes and weekly, without uploading packages.

## 0.1.7

- `scripts/check_local.sh` no longer requires a version increase on Dependabot pull requests, matching the Quality workflow; every other check still runs.
- Stop Dependabot Go module updates for `apps/desktop`: its `go.mod` replaces `ovpn` with the Core checkout overlaid at build time, so those updates always failed. `scripts/check_local.sh` still scans the desktop Go dependencies with govulncheck.

## 0.1.6

- Local checks on `main` or a merged commit no longer fail the version step; the increase is required only for commits not yet on `main`.

## 0.1.5

- Run Desk packages on demand: the `ci:full` label builds Linux and Windows packages on a PR; macOS packages and operator journeys run manually. Run the Quality, macOS package and operator journey checks locally with `scripts/check_local.sh`.
- Group Go dependency updates into one PR.
- `scripts/check_local.sh --post-status` posts a `local/desk-macos` commit status on the tested PR head when every check passes.

## 0.1.4

- Do not require a version bump on Dependabot pull requests; their release metadata must still be consistent.

## 0.1.3

- Put user creation, server setup, server diagnostics, and connection checks on Overview.
- Explain operations with CLI help and show active progress, per-target steps, and readable output in Activity.
- Keep live status independent of history and report which reading failed instead of marking the server unavailable.
- Show native configured-profile results, preserve fixed-width terminal output, and separate Xray version settings from deployment with clear command previews.

## 0.1.2

- Update GitHub issue and pull request templates to record ownership, review decisions, and release evidence.

## 0.1.1

- Update frontend dependencies and pinned GitHub Actions.
- Run validation and build downloadable development packages before merge.

## 0.1.0

- Clear stale subscription errors after a successful Resume and display the latest result.

- Clarify subscription setup requirements and verify the bundled worker handshake before packaging.

- Create and manage VPN subscriptions from the Users view and publish verified server entrypoints.

- Run platform builds on demand and make automatic PR quality checks opt-in.
- Keep the workspace available when a server has no user telemetry.
- Open Activity from a busy server wizard and continue the operation after the wizard closes.

- Added recovery from rejected SSH settings and limited Cancel to locally owned operations.
- Repaired links to the core guides and validated local documentation links in CI.

- First independent release of OVPN Desk, built against a pinned OVPN core.
- Added project documentation, versioned CI artifacts, and release validation.
