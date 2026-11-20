# Scenario coverage

| Scenario | Test | Status |
|---|---|---|
| PhoneEnterAddsALine | `ui/src/components/Composer.test.tsx` › on a touch screen › lets Enter insert a newline instead of sending; still sends from the Send button with the full multi-line text | unit, passing |
| DesktopEnterStillSends | `ui/src/components/Composer.test.tsx` › sends on Enter; shows Send on a fine-pointer keyboard's Enter key | unit, passing |
| (Ctrl/Cmd+Enter on touch) | `Composer.test.tsx` › sends on Ctrl+Enter from an attached keyboard | unit, passing |
| PhoneEnterAddsALine (built app) | `scripts/check-mobile-switch.mjs` (390x844 touch) | built app, passing |
| Real device (Gboard, iOS Safari) | manual | not done |
