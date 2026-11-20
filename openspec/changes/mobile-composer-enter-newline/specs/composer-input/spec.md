## ADDED Requirements

### Requirement: TouchEnterInsertsNewLine
On a touch device the composer SHALL insert a new line when the user presses Enter on the soft
keyboard, and SHALL send only from the Send button or Ctrl/Cmd+Enter. On a device with a fine
pointer, Enter SHALL send and Shift+Enter SHALL insert a new line.

#### Scenario: PhoneEnterAddsALine
- **GIVEN** the composer on a phone with a soft keyboard
- **WHEN** the user types text and presses Enter
- **THEN** a new line is added and no message is sent
- **AND** pressing Send sends the full multi-line text

#### Scenario: DesktopEnterStillSends
- **GIVEN** the composer on a desktop browser with a hardware keyboard
- **WHEN** the user presses Enter without Shift
- **THEN** the message is sent
