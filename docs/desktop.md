# User guide

This guide follows the screens of the app. For the first start, see [installation](install.md) and the [first steps](../README.md#first-steps).

- [How a change works](#how-a-change-works)
- [Overview](#overview)
- [Servers](#servers)
- [Users and access](#users-and-access)
- [Subscriptions](#subscriptions)
- [Automatic checks](#automatic-checks)
- [Backup and recovery](#backup-and-recovery)
- [High availability](#high-availability)
- [Server monitoring](#server-monitoring)
- [Activity](#activity)
- [Settings and search](#settings-and-search)
- [Use Desk together with the command line](#use-desk-together-with-the-command-line)

## How a change works

1. Fill in the form and select **Review changes**.
2. Desk shows the settings and the **Servers affected**. Select **Apply changes**. If the change can destroy data, you must first type a name to confirm.
3. The panel shows the current step for each server. **Continue in background** closes the panel, and the operation goes on. A small indicator in the top bar follows it.

"Completed" means that the operation finished. To see whether people can connect, look at the connection checks.

## Overview

![Overview](screenshots/overview.png)

- The headline says whether access works, based on the latest checks.
- **Setup** is a map of your servers. The color of a line shows whether that path works.
- **Needs attention** lists people whose access ends soon or whose traffic is almost used, with a button that fixes it.
- **Usage by connection method** shows today's traffic (UTC day) and the total. Servers report it after a deploy with Core 1.19.0 or later.

## Servers

![Servers](screenshots/servers.png)

### Add a server

1. Select **Add server** and keep **Direct connection**.
2. Enter the name and the server address. The connection domain is optional. The SSH user is `root` unless you change it. Log in with an SSH key, where an empty key file means your SSH agent, or with a password: Desk uses it once to install a key and does not save it. A different SSH port is under **Advanced settings**.
3. Select **Continue** and compare the **SSH host fingerprint** with the one in your provider's console. If they differ, stop.
4. Select **Trust this key and install**. Desk checks the server first. If something is in the way, it lists the points to fix; fix them and select **Retry**.
5. Select **Create access for the first person** to go on to the QR code.

A new server uses the REALITY connection method on port 443. Its firewall must allow this port.

### Connection methods

Open a server to see its **Connection methods**. A second method helps when a network blocks the first one.

| Method | Port | Before you turn it on |
| --- | --- | --- |
| REALITY | 443 | Nothing. This is the default. |
| TLS | 443, instead of REALITY | The domain points to the server, port 80 is free, and a certificate is issued by the [security playbook](https://github.com/agentram/xraykeeper/blob/main/docs/transports.md#enable-and-test) |
| Encrypted XHTTP | 13180 | Open the port on the server |
| Plain XHTTP | 13179 | Traffic is not encrypted in transport. Use it only as a last resort. |

**Turn on**, **Turn off** and **Make default** save the change. It reaches the server and its users after **Apply**.

### Update and maintain

Open a server:

- **Deploy XrayKeeper release and configuration** installs the version that Desk contains and applies saved changes. Connections drop for a short time.
- **Change desired Xray version** saves another Xray version. It takes effect with the next deploy.
- **More actions** has logs, restart, SSH settings, country, backup and removal.

To move a server, choose **More actions → Change server address**, then deploy to the new host. Users and keys stay the same. See [the Core guide](https://github.com/agentram/xraykeeper/blob/main/docs/cli.md#move-a-server-to-a-new-address).

There are two ways to remove a server. **Remove XrayKeeper from server** deletes the VPN from the host. **Remove server from XrayKeeper** only removes the record on your computer and works when the host is gone. If the host still answers, do them in this order.

## Users and access

![Users](screenshots/users.png)

A user exists on **all enabled servers**. A traffic limit counts separately on each server, over the last 30 days.

### Create access

![Create access](screenshots/create.png)

1. Select **Create and share**.
2. Enter a name. Choose a traffic limit and an end date, or keep **Server default** and **No end date**.
3. Review and apply. The link and the QR code appear when the user is ready.

Send the code only to its owner. Anyone who has it can use the VPN as this person.

If subscriptions are on, **Create and share** gives a subscription, and **Direct access** creates a user with a plain link for one server.

### Change access

Open a user:

- **Share access** shows the link and QR code again.
- **Check VPN connection** tests this person's access from your computer.
- **More actions** changes the limit or the end date, turns access off and on, or deletes the user.

**Access**, **Connected now** and **Traffic used** are separate facts. "No active connection" does not mean that access is broken, and an unknown value is not zero.

## Subscriptions

With a subscription, a person adds one link or code once, and the app gets later changes by itself: new servers, new connection methods and end dates.

To turn subscriptions on:

1. Prepare a standalone server (not part of an HA pool) with a domain and turn on its **TLS** connection method.
2. Open **Users → Set up subscriptions** and select **Serve from** this server. Apply the server.
3. Under **Servers offered**, select **Offer** for each server that people may use. For an HA pool, offer the entry server.

When you create access, choose how to deliver it:

- **One-time code:** for XrayKeeper Tunnel. It works for one phone and expires after 30 minutes.
- **HTTPS link:** for XrayKeeper Tunnel and other apps that support subscriptions. It can be used again, so treat it as a password.

To give access to a second phone, issue another code from the user's **More actions**. **Disable VPN and subscription** stops both. To stop only updates, use **Revoke profile updates**: profiles that are already on a phone keep working.

Desk refreshes subscriptions every five minutes while it is open. For updates without Desk, schedule `xraykeeper subscription sync`. See [subscriptions](https://github.com/agentram/xraykeeper/blob/main/docs/subscriptions.md) for the details.

## Automatic checks

Select **Enable automatic checks** to test the real access of every active user with every connection method.

- Checks run every 15 minutes, **only while Desk is open**, and use a little of each user's traffic.
- A check shows that access works **from your computer**. Another network can give another result.
- After sleep or a lost connection, old results are marked as out of date.

Some connection methods need an extra tool. Desk downloads a fixed version and verifies its checksum. You can also do this in **Settings → Prepare automatic checks**.

## Backup and recovery

There are two things to protect:

| What | How |
| --- | --- |
| Your computer: servers, users and keys | Copy the `~/.xraykeeper` folder to a safe place. It contains secrets. |
| A server | Open the server and choose **More actions → Create backup** before an update. The archive stays on the server, and its path is in the result. The same action saves a copy of your computer's data in `~/.xraykeeper/backups`. |

Each deploy also keeps a copy of the previous server files in `/opt/xraykeeper-backups`.

To restore a server, choose **More actions → Restore backup** and enter the path of the archive on the server, for example `/opt/xraykeeper-backups/<archive>.tgz`. Then restart it and run diagnostics. Restoring from Desk has not been tested on a separate host yet, so keep the [Core recovery guide](https://github.com/agentram/xraykeeper/blob/main/docs/upgrades.md#rollback-runbook) at hand.

If the host is lost, prepare a new one, use **Change server address** and install again. The keys and users come from your computer.

## High availability

An entry server accepts all clients and sends their traffic to several VPN servers. If one of them fails, new connections go to another. The entry itself is a single point of failure.

1. Add at least one normal server with REALITY.
2. Select **Add server → Entry server with backend failover** and choose the servers for the pool.
3. Create access as usual and offer the entry server in subscriptions.

After you add or remove a pool server, open the entry and select **Apply HA configuration**. Desk updates the servers in the safe order and stops if one of them fails.

Failover from Desk has not been tested on separate hosts yet. See [how HA works](https://github.com/agentram/xraykeeper/blob/main/docs/ha.md).

## Server monitoring

Monitoring is optional and runs on the server, also when Desk is closed. Open a server and find **Monitoring**:

- **Turn on monitoring** starts Prometheus, Alertmanager and Grafana.
- **Set up Telegram alerts** needs a bot token from BotFather and your numeric Telegram user ID. It deploys the server again.
- **Check** reads the current state. Desk does this only when you ask.

See [monitoring](https://github.com/agentram/xraykeeper/blob/main/docs/monitoring.md) for dashboards and the list of alerts.

## Activity

![Activity](screenshots/activity.png)

Activity keeps every operation with the result for each server. Open **View result** to read its output.

- After an interruption, **Continue after checking state** compares the servers with the plan and finishes user changes. Other changes need a new review.
- A failed operation that you no longer need can be dismissed. It stays under **Dismissed**.

## Settings and search

- **Language:** English, Russian or Chinese.
- **Appearance:** dark or light.
- **Diagnostic tools:** download the tools for automatic checks and advanced diagnostics.
- **Advanced settings:** a searchable list of all actions, including rare ones.

`⌘K` on a Mac or `Ctrl+K` opens a search for screens and actions. An action's panel shows the same operation as an `xraykeeper` command.

## Use Desk together with the command line

Desk and the `xraykeeper` command share `~/.xraykeeper`, so a user created in one appears in the other. Keep them on the same Core version. The [changelog](../CHANGELOG.md) names the Core version of each Desk release.
