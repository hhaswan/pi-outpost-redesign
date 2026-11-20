# Enter on a phone keyboard inserts a new line

## Why
In the composer, Enter always sends the message (`ui/src/components/Composer.tsx`,
`e.key === "Enter" && !e.shiftKey`). A phone soft keyboard has no Shift+Enter, so the user
cannot write a multi-line message and sends half-written text by mistake.

## What Changes
- On a touch device (coarse pointer, no hardware keyboard, phone layout from `useViewport()`),
  Enter inserts a new line; the Send button sends.
- Set `enterKeyHint="enter"` on the composer textarea on touch devices (`"send"` on desktop),
  so the keyboard shows the right key.
- Desktop keeps Enter to send and Shift+Enter for a new line.
- Optional: a setting "Enter sends message" (default on for desktop, off for touch).
- Keep IME composition handling (`isComposing`) and slash/mention menu behaviour (Enter picks
  the selected item while the menu is open).

## Impact
`ui/src/components/Composer.tsx`, possibly settings menu and config. Tests for the key handler.
