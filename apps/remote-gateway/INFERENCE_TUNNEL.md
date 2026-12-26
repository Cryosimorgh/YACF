# RimeForge relay administration and private inference
Windows: launch the gateway executable normally. Choose connection mode and bind/advertised addresses, then Start. The existing gateway settings, TLS certificate, fixed extension port and Android pairing protocol are reused. Stop closes public listeners and all inference streams. Linux retains the console menu; explicit relay flags continue to work.

The native administration window shows registered workstations, project phase, mobile last seen, active inference sessions, online host slots, peer IPs and encrypted bytes. It never displays inference content. Select an account by entering its ID in the account field; Enable/Disable persists the permission. Disabling a tunnel cancels active and waiting connections. Blacklist accepts IPs and CIDRs, applies immediately to tunnels and to subsequent legacy requests. New workstation approval is optional (off by default to preserve existing pairing). Registry stores credential hashes, not raw tokens. New tunnel credentials are displayed once; copy them securely.

## Inference setup
1. Create a named tunnel account in the admin window; copy its ID, host token and client token. Copy the relay TLS fingerprint from the running monitor.
2. On the model PC, create a JSON file with the following properties (use a unique 64-hex key generated locally with a cryptographically secure random generator):
   ```json
   {"Relay":"https://relay.example:8789","RelayFingerprint":"<relay fingerprint>","Account":"<account ID>","Token":"<host token>","EndToEndKey":"<separate shared secret>","Target":"http://127.0.0.1:1234","Slots":3,"ModelAPIKey":"","ClientToken":"<client token>"}
   ```
   Run the gateway executable with `--tunnel-host host.json`. Its model-host fingerprint is written to `~/.rimeforge/remote/inference-host/fingerprint.txt`. Model server must listen only on loopback. Keep host config private.
3. On the remote VS Code machine open **Settings → API profiles → Add API → Through RimeForge relay**. Enter the relay's public HTTPS URL and paste the private contents of `~/.rimeforge/remote/inference-host/client-pairing.json` from the model PC into Client pairing credentials. Select a discovered model (or enter its ID) and save. No separate local proxy or model URL is needed. Treat the pairing file like a password. If the host is running an earlier version that does not export the file, construct it using Relay, RelayFingerprint, Account, Token (client token), HostFingerprint, EndToEndKey.

   For other OpenAI-compatible clients, the optional legacy loopback proxy is still available. Create a separate JSON file:
   ```json
   {"Relay":"https://relay.example:8789","RelayFingerprint":"<relay fingerprint>","Account":"<account ID>","Token":"<client token>","EndToEndKey":"<same separate secret>","HostFingerprint":"<model-host fingerprint>","Listen":"127.0.0.1:8792","LocalAPIKey":"<local-only API key>"}
   ```
   Run `--tunnel-client client.json`. Set the RimeForge OpenAI-compatible profile base URL to `http://127.0.0.1:8792/v1` and API key to the local-only key. Model discovery and streaming use the configured host. Project tools and editing remain on the remote workspace. If VS Code runs an SSH/WSL extension host, run the client where the extension host executes.

Both endpoints connect outbound to the reachable relay. Each inference stream uses HTTP/1.1 CONNECT with nested, pinned TLS and separate end-to-end bearer authentication. Relay account credentials alone do not authorize the model host. The VS Code profile and legacy loopback proxy both apply gzip request compression. Compression is applied to the selected model context and decompressed before forwarding; no whole-project upload or cross-request cache is required. The relay never decrypts model requests. Only the documented model, chat-completions, responses and embeddings routes are permitted. No arbitrary TCP or HTTP forwarding. Four concurrent streams per account, 128 globally, max 64 MiB decoded requests, 30-minute maximum session. Host slots reconnect automatically; failed in-flight generation is not silently replayed.

The relay is the only publicly reachable service; this does not make an unreachable relay reachable without hosting or network connectivity. The GUI is local, not an exposed admin web page.
