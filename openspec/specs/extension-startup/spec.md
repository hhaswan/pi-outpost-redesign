# Extension Startup Specification

## Purpose

How a session behaves while its extensions are still starting: a message sent in that window waits
for them, so a rule an extension loads at start applies to the first tool call, and the wait is
shown and can be cancelled.

## Requirements

### Requirement: APromptWaitsForTheExtensions

A message sent while the session's extensions are still starting SHALL NOT run before they have
finished: the server SHALL hold it and run it once they have, extension commands included. The
session's snapshot SHALL say the extensions are still starting, and the client SHALL show a held
message as waiting for them rather than as being sent.

#### Scenario: APromptWaitsForTheExtensions
- **GIVEN** an extension whose `session_start` takes four seconds
- **WHEN** a client sends one of its commands as soon as it is greeted
- **THEN** the greeting says the extensions are still starting, and the command runs only after that `session_start` has finished

#### Scenario: TheHeldMessageSaysWhatItWaitsFor
- **GIVEN** a message has been sent and the extensions are still starting
- **WHEN** the conversation is shown
- **THEN** the message reads as waiting for extensions to start, with a cancel button, not as sending; once they have started it reads as sending

### Requirement: AWaitingPromptCanBeCancelled

A message held for the extensions SHALL be released, unsent, by abort or by the cancel button, and
the client SHALL be told why it was not sent. A start that never ends SHALL NOT hold it for ever.
Cancelling SHALL put the message's text back in the composer, unless the user has typed another
message there since.

#### Scenario: AbortReleasesAWaitingPrompt
- **GIVEN** an extension whose `session_start` never ends, and a message held for it
- **WHEN** the client aborts
- **THEN** an error says the message was not sent because it was waiting for the extensions to finish starting, the message never runs, and nothing is echoed as sent

#### Scenario: CancelGivesTheMessageBack
- **GIVEN** a message shown as waiting for extensions to start, and an empty composer
- **WHEN** the user presses cancel
- **THEN** the client sends abort and the message's text is back in the composer

#### Scenario: CancelKeepsANewerDraft
- **GIVEN** a message shown as waiting for extensions to start, and the user has typed another message in the composer
- **WHEN** the user presses cancel
- **THEN** the client sends abort and the composer keeps what the user typed

### Requirement: AQuestionAskedWhileASessionStartsIsShown

A question an extension asks while a new session starts SHALL reach every client of the project
after the snapshot announcing that session, whatever the order in which the binding and the
announcement happen. Questions of the replaced session, cancelled with it, SHALL NOT be shown again.

#### Scenario: ANewSessionsStartQuestionReachesTheClient
- **GIVEN** an extension asking a question in every `session_start`, and the first session's question answered
- **WHEN** the client starts a new session
- **THEN** the new session's question arrives after `session_replaced`, the answered one is not sent again, and once it is answered the client is told the extensions have started

### Requirement: AResumedTranscriptIsAvailableDuringExtensionStartup

When the embedded runtime switches to a saved conversation, the server SHALL publish the restored transcript as soon as the replacement session is ready to display. Extension startup SHALL proceed independently and report completion through `extensions_bound`. The previous runtime SHALL complete its shutdown before the replacement runtime starts.

#### Scenario: TenPopulatedSwitchesPublishBeforeExtensionsBind
- **GIVEN** two saved conversations with at least 150 messages and an extension that records startup and shutdown, opens four stdio MCP connections with 2–5 second initialize delays, and waits for confirmation when resumed
- **WHEN** the client switches between the conversations ten times and answers each startup question
- **THEN** each restored transcript arrives within two seconds and before confirmation and completion
- **AND** each outgoing extension closes its watcher and all four subprocesses before the incoming startup
- **AND** the tenth transcript and binding each take no more than 1.5 times as long as their first measurements in the controlled fixture
