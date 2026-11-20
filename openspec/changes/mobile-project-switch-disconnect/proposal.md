# Switching project on a phone must not show "Disconnected"

## Why
On a phone, switching to another open project (for example `pi-outpost-redesign`) shows
"Switching project", then "Disconnected · activity unknown", and the tab comes back on the
project it left. The server does not crash or close the socket (`pi-outpost.service`,
`NRestarts=0`, no close or error in the journal).

Measured 2026-11-21 against the running server (Node WebSocket client, `switch_workspace`
to `/root/pi-outpost-redesign`): the answer `workspace_switched` is **6,019,984 bytes**
(1478 transcript items, the largest item 1.08 MB). Probe acks on the server side answer in
under 100 ms, so the server event loop is not the bottleneck. On a phone link the ack queues
behind the 6 MB frame and the client's 5 s deadline fires: a false half-open detection.

Cause (confirmed in a built-app reproduction with a throttled link; real phone still to check):

- The client sends `connection_probe` every 5 s and declares the socket dead when no
  `connection_probe_ack` arrives within 5 s (`ui/src/useAgent.ts`, `probe()` / `deadline`).
  It then calls `disconnect(1006)` and `socket.close()`.
- A switch makes the server start the target agent (logs: "agent runtime built in 5.0s",
  session and extension load 3.5 s) and then send a `hello` that carries the transcript.
  The ack can wait behind synchronous startup work on the server event loop, or behind a
  large `hello` frame on a slow mobile link (head-of-line on one WebSocket), or behind
  `JSON.parse` and render of that `hello` on a slow phone main thread.
- Any of these makes the probe miss its 5 s deadline: a false half-open detection.
- The reconnect restores the last *acknowledged* workspace. The switch was never
  acknowledged, so the tab returns to the old project: "I did not move".

## What Changes
- Do not treat a slow probe as a dead socket while a switch, open or restore is in
  flight, or while frames are still arriving on the socket.
- Count any received frame as proof of life, not only `connection_probe_ack`.
- Pause the deadline while the page is busy handling a large frame; use a longer grace
  (for example 15 s) on a coarse pointer / phone, keep detection of real half-open sockets.
- When a reconnect happens during a switch, retry the switch target instead of falling back
  to the previously acknowledged project.
- Send only the tail of the transcript in every snapshot and let the client fetch the rest with
  `history_before` (the `olderItems` mechanism), so a switch does not move megabytes over a
  mobile link. Live items served this way stay editable.

## Impact
`ui/src/useAgent.ts` (probe, reconnect, restore), server agent start path in
`server/src/index.ts`, tests for the half-open scenario. No protocol change required.
