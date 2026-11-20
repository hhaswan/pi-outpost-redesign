## ADDED Requirements

### Requirement: SlowSwitchIsNotADisconnect
A tab SHALL NOT mark itself disconnected or close its socket only because a connection probe is
answered late while a project switch, open or restore is in flight, or while other frames still
arrive on the socket. A socket that receives no frame at all SHALL still be detected as half-open.

#### Scenario: PhoneSwitchesToALargeProject
- **GIVEN** a phone with a slow network and a slow CPU, connected to one open project
- **WHEN** the user switches to another open project whose agent start and `hello` take longer than the probe deadline
- **THEN** the tab shows "Switching project" and then the new project
- **AND** the tab never shows "Disconnected" and does not return to the project it left

#### Scenario: ReconnectDuringSwitchKeepsTheTarget
- **GIVEN** a switch to another project is in flight
- **WHEN** the socket really closes and the tab reconnects
- **THEN** the tab asks for the requested project again, not the previously acknowledged one

### Requirement: SnapshotCarriesTheTranscriptTail
A snapshot SHALL carry at most the newest part of the live transcript, bounded in item count and
size, and SHALL count the live items it leaves out in `olderItems`. `history_before` SHALL serve
those items after the compacted prefix, in order, with no gap or repetition, and they SHALL stay
editable.

#### Scenario: LongLiveTranscriptIsServedOnRequest
- **GIVEN** a session of 150 exchanges with no compaction
- **WHEN** a client receives its snapshot and walks `history_before` back to the start
- **THEN** the snapshot holds 200 items and `olderItems` is 100
- **AND** the walk returns the 100 earlier items, editable, so the whole conversation is shown once
