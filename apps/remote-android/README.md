# RimeForge Remote (native Android)

First development milestone: one independently running workstation gateway, live VS Code session bridge, native Android client, and signed APK update pipeline. Telegram is intentionally not included.

## Build and pair

1. Build the gateway in `apps/remote-gateway` using `go build .` (Go 1.22+), or obtain the Windows gateway executable from the Remote CI artifact/release.
2. Run `rimeforge-remote-gateway-windows-amd64.exe -listen 192.168.1.10:8789` with your workstation's private LAN or VPN IP. The default HTTPS listener is loopback-only. The extension bridge uses fixed loopback port 8790 and a separate desktop token, created by the gateway in `~/.rimeforge/remote`. The mobile token and certificate fingerprint are printed in the gateway console. Keep them private; restrict the Windows firewall to the trusted network and do not expose the service directly to the Internet.
3. Install the signed Android APK and open the app. Enter the HTTPS address, token and exact certificate SHA-256 printed on your workstation. The app pins that certificate and encrypts the token using Android Keystore.
4. Open the RimeForge sidebar once in each participating VS Code workspace. The bridge registers every three seconds when the gateway is running. The gateway is opt-in via the local desktop-token file; deleting that file disables desktop registration (restart the gateway to recreate it).
5. Select a project, inspect the recent transcript, send a new task, queue a follow-up, Shove or Stop. Remote commands target the observed task ID; stale targets are rejected. Commands are delivered at most once per gateway lifetime; if a response is lost, inspect the desktop before repeating.

The gateway uses a 120-second no-progress threshold and 15-second heartbeat threshold. Completion alerts are immediate when the desktop is not focused/visible, otherwise delayed 90 seconds unless acknowledged. Returning to the visible desktop chat is an acknowledgement proxy, not verified reading. A selected visible mobile chat acknowledges completion. Change thresholds with `-stall` and `-grace`.

The Android foreground monitoring service uses a persistent notification. Grant notification permission. Android may suspend or stop the service, including Android 15 data-sync limits; reliable push when the app is stopped/asleep needs a future push integration. A private VPN can connect the phone from outside the LAN.

## Auto-update (from the first signed build)

Checks GitHub on launch and every 30 minutes during monitoring, downloads new Android APKs automatically by default, validates HTTPS source, published SHA-256 digest, size, version, package identity and matching installed signing certificate, then offers the Android installer. No manual APK browsing is necessary. On the first update allow installation from RimeForge Remote in Android settings. OS confirmation is mandatory for ordinary sideloaded installs. The user can disable automatic checks or check manually.

### One-time release signing setup

Create a persistent Android release key on a trusted machine (do not commit it):

```sh
keytool -genkeypair -keystore remote-release.jks -alias remote -keyalg RSA -keysize 3072 -validity 10000
```

Store these **repository Actions secrets**:
- `REMOTE_ANDROID_KEYSTORE_BASE64`: base64-encoded keystore
- `REMOTE_ANDROID_STORE_PASSWORD`
- `REMOTE_ANDROID_KEY_ALIAS` (e.g. remote)
- `REMOTE_ANDROID_KEY_PASSWORD`

Keep a separate secure backup of the key. Never rotate it casually: installed APKs accept only updates signed with the same identity. CI publishes an installable debug development APK and gateway binaries under a separate `remote-dev-v1.0.N` prerelease tag when secrets are missing. These previews are deliberately excluded from the updater; their ephemeral signing keys do not guarantee update continuity. Uninstall a debug build before installing the first production-signed APK if signatures differ.

## Milestone boundaries

Current gateway state is in memory, the phone connects to one paired gateway at a time, and recent active chat output is polled (last 80 messages, truncated to 6,000 characters each). No remote history restoration, file uploads, diff viewer, model/skill controls, approval execution, automatic recovery/retry, persistent command journal, relay or FCM is implemented yet. Desktop approval remains local. The gateway does not expose arbitrary command execution or model keys. Mobile transcript may include sensitive code and tool output; pair only devices and workstations you trust. This is a development milestone, not a production security audit.
