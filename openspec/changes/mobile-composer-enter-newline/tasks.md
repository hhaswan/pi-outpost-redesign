# Tasks

## 1. Behaviour
- [x] 1.1 Detect touch input with `useViewport().coarse` (coarse pointer; a narrow desktop window with a mouse keeps Enter to send) in `Composer.tsx`.
- [x] 1.2 On touch: Enter inserts a new line, no submit; Send button submits.
- [x] 1.3 Set `enterKeyHint` on the textarea: `"enter"` on touch, `"send"` on desktop.
- [x] 1.4 Keep desktop behaviour: Enter sends, Shift+Enter new line; Ctrl/Cmd+Enter sends on every device.
- [x] 1.5 Keep the slash/mention menu: Enter picks the selected item while the menu is open.
- [x] 1.6 Setting "Enter sends message" under Settings › This device (`ui/src/enterSends.ts`, local storage; unchosen follows the pointer).

## 2. Verification
- [x] 2.1 Unit tests (`ui/src/components/Composer.test.tsx`, "on a touch screen") for the key handler: touch Enter adds `\n`; desktop Enter submits; IME composing does not submit.
- [x] 2.2 Built-app Playwright test at 390 px with touch (`scripts/check-mobile-switch.mjs`: Enter gives `line one\nline two`, nothing sent). Desktop 1280 covered by unit tests only.
- [x] 2.3 Scenario-to-test matrix in `scenario-coverage.md`.
- [ ] 2.4 Real device check on Android Chrome (Gboard) and iOS Safari.
- [ ] 2.5 Full UI suite, strict OpenSpec validation, deploy through the custom updater.
