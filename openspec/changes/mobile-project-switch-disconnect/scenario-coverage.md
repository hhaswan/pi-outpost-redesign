# Scenario coverage

| Scenario | Test | Status |
|---|---|---|
| PhoneSwitchesToALargeProject | `ui/src/useAgent.test.ts` › does not call a socket dead while a switch's big answer is still arriving; gives a touch screen a longer probe grace than a desktop; counts any frame … as proof the socket is alive | unit, passing |
| ReconnectDuringSwitchKeepsTheTarget | `ui/src/useAgent.test.ts` › asks again for the project a dropped socket was switching to, not the one left | unit, passing |
| HalfOpenBrowserConnection (existing) | `ui/src/useAgent.test.ts` › detects a half-open socket when the server misses a connection probe | unit, passing |
| Built-app at 390 px with throttling | `scripts/check-mobile-switch.mjs` | built app, passing; fails on build 221c36c |
| Snapshot tail served on request | `server/test/snapshotTail.test.ts`; `server/test/history-wire.test.mjs` › a long live transcript is sent as its tail …; a compacted session with a long live tail … | unit and wire, passing |
| Reconnecting status | `ui/src/components/ActivityStrip.test.tsx` › a recent drop reads as reconnecting, a long one as disconnected | unit, passing |
| Open project then drop | `ui/src/useAgent.test.ts` › lands on a project it opened when the socket drops before the answer | unit, passing |
| Real device | — | not done |
