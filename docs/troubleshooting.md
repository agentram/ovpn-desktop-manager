# Troubleshooting

## Desk does not start

- **macOS says that the app cannot be opened.** The development package is not notarized. See [development packages](install.md#development-packages).
- **Windows:** install Microsoft WebView2 Runtime.
- **Linux:** install GTK 4 and WebKitGTK 6. On Ubuntu 24.04 the packages are `libgtk-4-1` and `libwebkitgtk-6.0-4`.
- **The app opens but reports a worker problem.** Keep `ovpn-worker` next to `ovpn-desk`, and take both from the same package. Desk refuses a worker that does not match.

## Desk cannot reach a server

1. Open the server and choose **More actions → Check SSH access**.
2. Connect with the same key in a terminal: `ssh -i <key> root@<server-ip>`.
3. If the key or the user is wrong, choose **More actions → Update SSH access**.

**The server key has changed.** This is expected after you reinstall the host. If you did not, stop: someone may be answering in its place. Compare the fingerprint in your provider's console before you accept a new key.

**Installation stops.** The SSH user must be `root` or have `sudo` without a password. Port 443 must be free.

## A person cannot connect

1. Open the user. Check that access is on, the end date has not passed and there is traffic left.
2. Select **Check VPN connection**.
   - It passes: the server works. Send the link again and try another network on the phone.
   - It fails: open the server and select **Run server diagnostics**.
3. If only one network has the problem, turn on a second [connection method](desktop.md#connection-methods).
4. For more detail, choose **More actions → Explain connection problem**.

The Core guide covers [server-side troubleshooting](https://github.com/agentram/ovpn/blob/main/docs/troubleshooting.md) step by step.

## A check failed, but people are connected

The check runs from your computer. Your own network may block the connection method. Compare with **Connected now** and run the check again from another network.

## An operation failed

Open **Activity**, then **View result**. Steps that finished are kept.

| Message or state | What to do |
| --- | --- |
| Another operation is running | Wait for it, or close the `ovpn` command that is using the same data |
| The plan is out of date | Something changed after the review. Start the action again |
| The operation was interrupted | Select **Continue after checking state** if it is offered, or start again |
| Creating a user was not confirmed | Select **Create again**. No user was created |

## Subscriptions

- **Set up subscriptions offers no server.** You need a standalone server with a domain and the TLS connection method.
- **New users get plain links instead of a subscription.** Apply the server that serves subscriptions, and offer at least one server.
- **A code does not work.** It works once and expires after 30 minutes. Issue a new one.

## Ask for help

Open a [bug report](https://github.com/agentram/ovpn-desktop-manager/issues/new/choose) with the version from **Settings**, your system and the steps. Remove server names, addresses, user names, links and QR codes from text and screenshots.
