# Native UNIFIED7 server continuity

This optional supervisor is for the existing native Termux checkout only. It uses the existing start.cjs and build artifacts, stays on 127.0.0.1:3000, disables automatic payouts on any server it starts, and never stops a healthy server or creates a replacement ledger, wallet, PIN, signer, or credentials.

Run in native Termux:

```sh
cd "$HOME/unified7"
node --test ops/termux/local-supervisor.test.mjs
mkdir -p "$HOME/.unified7/logs"
umask 077
nohup node ops/termux/local-supervisor.mjs >"$HOME/.unified7/logs/server-supervisor.log" 2>&1 </dev/null &
curl -fsS --max-time 3 http://127.0.0.1:3000/api/healthz
```

The exclusive lock prevents multiple copies of this supervisor; it checks for a healthy server, an occupied port, an existing booting server, and real build artifacts before any start. A concurrent external launcher is not covered by its lock. It rechecks immediately before spawning, waits on existing startup rather than killing it, and uses a bounded 15–30-second polling interval. It does not rebuild. Keep only one supervisor implementation active. Stopping the supervisor leaves the existing server running.

Android can still suspend or force-stop Termux regardless of process supervision. The supervisor requests the native Termux wake lock. For a persistent Desktop Commander bridge, allow unrestricted/background battery usage in Android's Termux application settings and keep the existing authenticated bridge process active. This does not change pairing credentials or start another bridge. A wake lock is not proof of a connected remote session or automatic restart after device reboot.

The tests use isolated fixtures, no wallet or financial network, and a temporary loopback HTTP listener. Native installation, restart after an actual process exit, and live remote bridge persistence must be verified separately on the phone.
