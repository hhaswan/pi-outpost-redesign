# Tasks

## 1. Reproduce and confirm the cause
- [ ] 1.1 Reproduce on a phone (Android Chrome, iOS Safari) over the real network: switch to a large project (`pi-outpost-redesign`) and record the WebSocket close code and timing (remote devtools).
- [x] 1.2 Reproduce in Playwright (`scripts/check-mobile-switch.mjs`): 390x844 touch, CPU 4x, a TCP proxy throttling the server to 200 KB/s (Chromium network emulation does not slow WebSocket frames, and the socket compresses repetitive text, so the fixture uses random text). The deployed build 221c36c shows `Idle → Switching project → Disconnected · activity unknown → Idle` and stays on the old project; snapshot 4.45 MB.
- [x] 1.3 Cause: the probe deadline. The proxy never closes the socket in the reproduction, so the drop is the client's own `disconnect(1006)` from `probe()`.
- [x] 1.4 Measure probe ack latency and snapshot size during `switch_workspace`: ack < 100 ms on the server, `workspace_switched` 6.0 MB (1478 items).
- [x] 1.5 Record the confirmed cause in this proposal before changing code.

## 2. Fix false disconnect
- [x] 2.1 Treat any incoming frame as liveness; reset the probe deadline on every `onmessage`.
- [x] 2.2 Extend the probe deadline while any switch is in flight: `switch_workspace`, `open_project`, start-screen picks (`state.switching`) and a reconnect restore.
- [x] 2.3 Use a longer probe grace on coarse pointer (15 s; 60 s while a switch or restore is in flight); keep the existing half-open detection (scenario `HalfOpenBrowserConnection`).
- [x] 2.4 Trim every snapshot to its tail (`server/src/snapshotTail.ts`: at most 200 items, 512 KB past the 10 newest); the cut is kept per socket and served through `history_before` after the compacted prefix, still editable. Fixture snapshot 4.45 MB → 530 KB.

## 3. Reconnect to the requested project
- [x] 3.1 When the socket drops during a switch, reconnect and retry the pending switch target instead of the last acknowledged workspace.
- [x] 3.2 Show "Reconnecting…" instead of "Disconnected · activity unknown" during a short, expected gap.

## 4. Verification
- [x] 4.1 Unit tests in `ui/src/useAgent.test.ts` (4 new, each fails without the fix); the existing half-open test still passes.
- [x] 4.2 Built-app Playwright test `scripts/check-mobile-switch.mjs` (added to `update-custom-native.sh`): passes on the new build (`Idle → Switching project → Idle`, 4.3 s), fails on build 221c36c.
- [x] 4.3 Scenario-to-test matrix in `scenario-coverage.md`.
- [ ] 4.4 Real device check on Android Chrome and iOS Safari.
- [ ] 4.5 Full UI and server suites (done: UI 2922 passed; server 5064 passed, 10 failed: 8 fail the same without this change, 2 (`deferredToolsWire`, `piPackagesInstallWire`) pass when re-run), strict OpenSpec validation (CLI not installed), deploy through the custom updater.
