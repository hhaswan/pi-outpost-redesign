## REMOVED Requirements

### Requirement: Read-only Pi CLI history

**Reason**: Web and the Pi CLI now share session files; CLI history is no longer read-only in web.
**Migration**: CLI history is listed by the requirement "Pi CLI history in the session menu".

## ADDED Requirements

### Requirement: Pi CLI history in the session menu

The session menu SHALL list bounded metadata from the Pi CLI's per-cwd directory under
the configured agent root, alongside the flat directory's sessions. These sessions
SHALL be openable, renamable and deletable like any session. Search SHALL use their
titles, opening messages and cached transcript text. An unverified old title SHALL NOT
be shown as current.

#### Scenario: CliHistoryIsSelectable
- **GIVEN** a Pi CLI session saved for the active project in its per-cwd directory
- **WHEN** the user renames it and opens it from the session menu
- **THEN** the new name is listed and the conversation opens with its transcript

#### Scenario: CliHistorySearchAndProjectIsolation
- **GIVEN** saved CLI sessions in two different project directories
- **WHEN** the user searches the first project's session menu by name or opening message
- **THEN** matching CLI history appears without any session from the other project

### Requirement: Progressive session metadata

Progressive history SHALL send the newest 20 indexed conversations before scanning CLI
history, then send the complete list. Recent SHALL use the same sequence with its five-row
limit. Other clients SHALL receive a single merged list.

Each entry SHALL include a message count. Outpost metadata SHALL take priority when
both stores contain the conversation. CLI-only titles and counts SHALL be resolved after
the first reply, using a bounded cache keyed by file version.

#### Scenario: IndexedPagePrecedesCliHistory
- **GIVEN** the project has more than 20 Outpost index entries and additional CLI history
- **WHEN** a client requests a progressive session list
- **THEN** the first reply contains the 20 newest Outpost entries and their message counts
- **AND** the second reply contains merged history including the CLI entries and their message counts

#### Scenario: StableTitlesAcrossReloads
- **GIVEN** one conversation has conflicting titles in the Outpost index and the CLI history
- **WHEN** the session list is requested on five new connections
- **THEN** the complete lists have identical titles, counts and ordering
- **AND** the conversation uses the indexed title and appears once
- **AND** the first progressive Sessions and Recent replies already contain the indexed titles and message counts

#### Scenario: CliHistoryDetailsAreCached
- **GIVEN** a Pi CLI session whose transcript contains a word absent from its title and opening message
- **WHEN** the session menu is listed and then searched for that word
- **THEN** the search finds it with a snippet, a later list shows its message count, and a changed file is read again
