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
- **Needs attention** lists people whose access ends soon or whose traffic is almost used, with a button that fixes it. It also reminds you when there is no recent [copy of the workspace](#copy-of-the-workspace).
- **Usage by connection method** shows today's traffic (UTC day) and the total. The panel of a server shows the same for its methods. Servers report it after a deploy with Core 1.19.0 or later.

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

Open a server to see its **Connection methods**. Several can be on at once: when a network blocks one, people use another. The list comes from the Core that Desk contains, and each method shows its port, the apps that support it, its traffic and what is missing.

| Method | Port | When to use it | What it needs |
| --- | --- | --- | --- |
| REALITY | 443/tcp | Start here | Nothing. It is the default. |
| TLS | 443/tcp, instead of REALITY | REALITY is blocked | A domain and a certificate |
| Encrypted XHTTP | 13180/tcp | Port 443 is blocked or slow | An open port |
| XHTTP + REALITY | 443/tcp, or 8443/tcp next to TLS | REALITY connects but is slow or breaks | An open port when it is 8443 |
| XHTTP + TLS | 443/tcp | TLS connects but is slow or breaks | TLS turned on |
| Hysteria2 | 443/udp | The network is slow or loses data | A domain, a certificate and an open port |
| Plain XHTTP | 13179/tcp | Nothing else works | An open port. The method itself does not encrypt. |

To turn a method on or off, or to make it the default:

1. Select **Turn on**, **Turn off** or **Make default**. Desk compares the saved methods with the ones that the server runs and shows which links stop, which ports must be open and what else the deploy brings. Changes that were saved earlier are part of it. TLS and REALITY share a port, so one takes the place of the other.
2. Confirm. Desk looks for the certificate when the method needs one, saves the change and applies it to the server. Connections can break for a moment.
3. If the certificate is missing, nothing is changed. Select **Get a TLS certificate**, and Desk comes back to the method.
4. If the server reports that its firewall blocks the port, Desk stops before the deploy. Open the port, then select **Apply**.
5. If the server does not take the change, select **Try again** or **Take the change back**. Desk applies the former methods again, unless every server has returned to them already. In a pool Desk names a server that was changed from another computer, and applies the former methods to the servers behind the entry without it.

XHTTP + REALITY, XHTTP + TLS and Hysteria2 are new. After you turn on one of them, XrayKeeper before 2.3.0 and older versions of Desk cannot open the workspace, also when you turn it off later. Hysteria2 also needs Xray 26.12.22 or later: Desk offers to update the server.

Desk names the port to open. Open it in the firewall of the server and in the panel of the provider. Then send people a new link; apps with a subscription get the method by themselves. Plain XHTTP is not part of subscriptions, so it always needs a link of its own. XrayKeeper Tunnel for Android supports XHTTP + REALITY, XHTTP + TLS and Hysteria2 from 0.7.0.

The default method cannot be turned off: make another one the default first. An entry server cannot use Encrypted XHTTP and Hysteria2.

**Which method works best from here?** checks all methods that are on, one after another, as the person you choose, and shows how much quota this person has left. It shows which work, the delay and the speed, the best first. It uses about 10 MB of this person's traffic for each method. The result is for the network of your computer.

**Get a TLS certificate** asks Let's Encrypt for a free certificate. You must accept the terms of Let's Encrypt first, and the domain becomes visible in public lists of certificates. The domain must lead to the server. The server renews the certificate by itself and needs port 80 for it.

### Update and maintain

Open a server:

- **Deploy XrayKeeper release and configuration** installs the version that Desk contains and applies saved changes. Connections drop for a short time.
- **Change desired Xray version** saves another Xray version. It takes effect with the next deploy.
- **Deploy settings** shows the settings of the Telegram bot, the security profile, diagnostics, ports and images. A change reaches the server with the next deploy. Desk does not accept secrets here, because operations are kept in a history. It shows the command for a terminal instead.
- **More actions** has logs, restart, SSH settings, country, backup and removal.

If a deploy does not work, the server returns to its backup by itself. The panel then says that the server works as before, and which changes wait for the next deploy. If the return does not work either, Desk does not know what the server uses. The server then keeps a warning and the **Apply** button until a deploy succeeds.

Sometimes the server cannot take access away again from people whom you removed after that backup. Desk then shows a red box. Deploy the server at once: until a deploy succeeds, their access is open.

To move a server, choose **More actions → Change server address**, then deploy to the new host. Users and keys stay the same. See [the Core guide](https://github.com/agentram/xraykeeper/blob/main/docs/cli.md#move-a-server-to-a-new-address).

There are two ways to remove a server. **Remove XrayKeeper from server** deletes the VPN from the host. **Remove server from XrayKeeper** only removes the record on your computer and works when the host is gone. If the host still answers, do them in this order.

### The server was changed from another computer

Two computers can manage one server, for example after you restored a copy. When this computer does not have the last change of the server, Desk refuses to change it. Select **See what differs**: Desk shows who would lose access, who would be added and whose access would change.

- Better: make a new copy on the other computer, quit Desk here and restore it with `xraykeeper workspace import <file> --replace`.
- Or type the name of the server and select **Go on from this computer**. The next deploy or user change then replaces what the other computer did.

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

**Users → Support contact and announcement** tells people whom to ask and what is planned. Apps and the subscription page show it. Use addresses that start with `https://` and one line of text.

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
| Your computer: servers, users and keys | Make a [copy of the workspace](#copy-of-the-workspace) in another place. |
| A server | Open the server and choose **More actions → Create backup** before an update. The archive stays on the server, and its path is in the result. The same action saves a copy of your computer's data in `~/.xraykeeper/backups`. |

### Copy of the workspace

If this computer is lost, the servers keep working for people, but nobody can manage them. A copy is one encrypted file with your servers, users, keys and subscriptions. It can be on a USB drive or in a folder that is synced to another computer.

Open **Settings → Copy of the workspace**:

1. Choose a folder.
2. Type a new password of at least 12 characters, twice. **Nobody can open the copy without it, and it cannot be reset.** Keep it in a password manager.
3. Keep **Save the password in the keychain of this computer** on, if you want copies with one click and automatic copies.
4. Select **Make a copy**. Desk reads the file back and lists what is not in it, such as SSH keys from other folders. **Advanced settings** can include these keys.

Automatic copies are made every day, week or month, **only while Desk is open**. The newest 10 copies of this workspace stay in the folder unless you choose another number. Older ones are deleted. After you choose another folder, Desk makes a copy there within a few minutes. If the folder is not there, for example because a drive is not connected, Desk waits and makes the copy when the folder is back. On Linux, the folder of a drive that is not mounted is often still there as an ordinary empty folder. Desk then writes the copy to the disk of this computer. Choose a folder inside the drive, not the mount point itself.

Without a keychain, Desk asks for the password each time and makes no copies by itself. On a Mac, other programs that run as you can also ask the keychain for this password.

Desk reminds you when the last copy is older than 30 days, or when there is none after a week.

### Restore on a new computer

1. Quit Desk on the old computer. Install the same or a newer Desk on the new one. Desk 0.15.0 and earlier do not open a restored workspace, because they do not check whether a server is newer than the copy.
2. On the first screen select **Restore a workspace**, choose the file and type its password. Nothing changes on the servers. Desk cannot be closed until the restore has ended.
3. Desk lists what is left to do, for example an SSH key that was not in the copy.
4. Open the list of users and compare it with the people who should have access. Changes made after the copy are not in it.
5. If a server delivers subscriptions, they wait. After you compared the list, select **Send subscriptions** on the **Users** screen. A deploy of that server sends them too, so Desk asks there as well.

Manage the servers from one computer only. Desk restores a copy only when this computer has no servers and users. To replace a workspace, use [the command line](https://github.com/agentram/xraykeeper/blob/main/docs/workspace-copy.md#restore).

### Backup of a server

Each deploy also keeps a copy of the previous server files in `/opt/xraykeeper-backups`.

To restore a server, choose **More actions → Restore backup** and enter the path of the archive on the server, for example `/opt/xraykeeper-backups/<archive>.tgz`. Then restart it and run diagnostics. See also the [Core recovery guide](https://github.com/agentram/xraykeeper/blob/main/docs/upgrades.md#rollback-runbook).

If the host is lost, prepare a new one, use **Change server address** and install again. The keys and users come from your computer.

## High availability

An entry server accepts all clients and sends their traffic to several VPN servers. If one of them fails, new connections go to another. The entry itself is a single point of failure.

1. Add at least one normal server with REALITY.
2. Select **Add server → Entry server with backend failover** and choose the servers for the pool.
3. Create access as usual and offer the entry server in subscriptions.

After you add or remove a pool server, open the entry and select **Apply HA configuration**. Desk updates the servers in the safe order and stops if one of them fails.

See [how HA works](https://github.com/agentram/xraykeeper/blob/main/docs/ha.md).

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

`⌘K` on a Mac, or `Ctrl K` on Windows and Linux, opens a search for screens and actions. An action's panel shows the same operation as an `xraykeeper` command.

## Use Desk together with the command line

Desk and the `xraykeeper` command share `~/.xraykeeper`, so a user created in one appears in the other. Keep them on the same Core version. The [changelog](../CHANGELOG.md) names the Core version of each Desk release.
