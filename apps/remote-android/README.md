# RimeForge Remote (native Android)

First development milestone: one independently running workstation gateway, live VS Code session bridge, native Android client, and signed APK update pipeline. Telegram is intentionally not included.

## Build and pair

1. Build the gateway in `apps/remote-gateway` using `go build .` (Go 1.22+), or obtain the Windows gateway executable from the Remote CI artifact/release.
2. Run `rimeforge-remote-gateway-windows-amd64.exe` without arguments. The mobile listener binds `0.0.0.0:8789` and prints LAN/VPN endpoints and the detected public IPv4 address (lookup via api.ipify.org; disable with `-discover-public-ip=false`). Use `-advertise example.net:8789` to override the displayed public address, or `-listen 127.0.0.1:8789` to restrict access to this PC. The printed public IP is not a reachability test. For direct Internet access, allow inbound TCP 8789 in the workstation firewall and forward it from your router to the workstation LAN IP if behind NAT. CGNAT may prevent inbound connections; use a private VPN or relay instead. Internet exposure carries risk; a private VPN or IP-restricted firewall is preferable. The extension bridge remains on fixed loopback port 8790; never forward that port. Keep the mobile token private.
3. Install the Android APK and enter the public IP, LAN IP or hostname (optionally with `:port`, defaults to 8789), token and exact certificate fingerprint printed on the workstation. There is no need to configure a domain, web server, certificate authority or HTTPS URL: the gateway creates its own certificate and the app automatically uses encrypted TLS with exact certificate pinning. The token is encrypted using Android Keystore.
4. Open the RimeForge sidebar once in each participating VS Code workspace. The bridge registers every three seconds when the gateway is running. The gateway is opt-in via the local desktop-token file; deleting that file disables desktop registration (restart the gateway to recreate it).
5. Select a project, inspect the recent transcript, send a new task, queue a follow-up, Shove or Stop. Remote commands target the observed task ID; stale targets are rejected. Commands are delivered at most once per gateway lifetime; if a response is lost, inspect the desktop before repeating.

The gateway uses a 120-second no-progress threshold and 15-second heartbeat threshold. Completion alerts are immediate when the desktop is not focused/visible, otherwise delayed 90 seconds unless acknowledged. Returning to the visible desktop chat is an acknowledgement proxy, not verified reading. A selected visible mobile chat acknowledges completion. Change thresholds with `-stall` and `-grace`.

The Android foreground monitoring service uses a persistent notification. Grant notification permission. Android may suspend or stop the service, including Android 15 data-sync limits; reliable push when the app is stopped/asleep needs a future push integration. A private VPN can connect the phone from outside the LAN.

## Auto-update (from the first signed build)

Checks GitHub on launch and every 30 minutes during monitoring, downloads new Android APKs automatically by default, validates HTTPS source, published SHA-256 digest, size, version, package identity and matching installed signing certificate, then offers the Android installer. No manual APK browsing is necessary. On the first update allow installation from RimeForge Remote in Android settings. OS confirmation is mandatory for ordinary sideloaded installs. The user can disable automatic checks or check manually.

### One-time release signing setup

On Windows, with JDK 17+ and GitHub CLI authenticated as a repository administrator, run `powershell -ExecutionPolicy Bypass -File apps/remote-android/setup-signing.ps1` from the checkout. It generates the key outside the repo, stores its password with Windows DPAPI, configures all four GitHub secrets and dispatches the release workflow. Re-running reuses the existing key. Securely back up the key and its password; the DPAPI file alone is not a portable backup.

Alternatively, configure signing manually:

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


## Shared relay mode

Run **one** gateway on a reachable server, rather than a gateway on every development workstation. On the server, provision each isolated user account with:

```sh
./rimeforge-remote-gateway-linux-amd64 -create-account alice
./rimeforge-remote-gateway-linux-amd64 -create-account bob
./rimeforge-remote-gateway-linux-amd64 -listen 0.0.0.0:8789
```

Restart the relay after adding accounts. Allow inbound TCP 8789 on the relay only. Each account gets separate desktop and mobile bearer tokens, and its own in-memory session/command registry. Distribute only the correct account's credentials to its owner. Copy the relay's **public** certificate (`~/.rimeforge/remote/remote.crt`, never `remote.key`) to each workstation.

Configure each workstation once with `apps/remote-android/setup-relay.ps1` on Windows. Supply the relay's reachable address, that user's desktop token, the relay fingerprint, and path to the public certificate. Every VS Code window uses that same per-user config automatically. No inbound port forwarding or separate gateway is needed on a workstation in relay mode. Android pairs to the relay address using the corresponding **mobile** token and the same fingerprint. To switch back to local mode remove `~/.rimeforge/remote/relay.json`.

The relay is a trusted intermediary: it receives and processes chat text, and separate tokens isolate users, not the relay administrator. TLS is pinned in both clients. There is no anonymous registration, per-device revocation, persistent database or end-to-end encryption from desktop to phone yet. Keep credential files private. A gateway restart loses ephemeral state; clients republish their snapshots.

## Chat management

The new project and chat screens show active sessions across connected windows and workstations. Saved workspace chats are browsable without changing the active desktop chat. History metadata is refreshed every 30 seconds, up to 2,000 matching saved chats per workspace from the most recent 10,000 history entries. Historical messages are read in pages of 80, with individual text rows limited to 6,000 characters. New chat is a draft until the user sends its first prompt. Resuming a saved chat or starting a new one requires the selected controller to be idle; it never cancels an ongoing task to switch chats. Existing RimeForge controllers still run one live chat per window; simultaneous independent chats in the same window require further SDK lifecycle work. Separate windows/workstations can run simultaneously on the same relay.


## Remote controls and project launch

Use the VS Code command palette:
- **RimeForge: Remote: Connect to Relay** — enter the relay address, per-account desktop token and public certificate fingerprint, and choose the relay public certificate. Every activated VS Code window on that workstation reads the same configuration.
- **RimeForge: Remote: Approve Project Root** — explicitly allow opening and creating directories below a chosen local parent directory. Workspace Trust still applies.

The Android Connections screen distinguishes workstations (persistent randomly generated workstation ID) and window sessions (per-process ID). One relay certificate authenticates the relay, not individual machines; per-user tokens isolate accounts. Workstations under one account share a desktop token, so this is not per-device credential isolation. The relay administrator can see traffic. Open/created projects launch in a new VS Code window. Previously observed projects are cached locally on the workstation and metadata on the phone. Only projects observed while the bridge runs are cataloged.

The desktop publishes typed capability descriptors with controls, options and values. Android renders those generically; new descriptors of an existing type do not need an APK redesign. The initial set includes configured API profiles/model switching, reasoning effort/style, web search, plan/act, individual auto approval permissions, skills, several execution settings, context compaction, graph indexing and Git completion. Git completion is a remote prompt preference, using the shared desktop prompt helper, not an unconditional push. Credentials are not returned. Additional desktop features must register descriptors/handlers; no unrestricted generic RPC proxy is exposed.

Pending questions and approvals are bound to the exact chat and message timestamp. A question waiting for an answer is not a completed task or stalled execution. Android presents selectable choices, custom answers, approve/reject actions and a compact API usage row.

## Voice

Android Settings > Voice & speech: optional Vosk small English (40 MB) or Persian (53 MB) recognition models, downloaded from the official Vosk model server into app-private storage. Recognition is local. Downloads validate HTTPS, size, ZIP paths, extracted layout and Vosk loadability; no pinned upstream archive hash is available in this implementation. The microphone permission is requested only for dictation. The composer holds editable recognized text and never sends it automatically. Android offline TTS uses installed local voices; enable it to show Listen buttons. Desktop assistant responses provide optional local Voice/Listen/Stop buttons; Windows uses System.Speech, macOS say, Linux espeak-ng (install it if unavailable). No audio or speech credentials pass through the relay. Both features are opt-in.
