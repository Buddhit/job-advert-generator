# Lessons

## 2026-12-28: start smaller

- Correction: the first plan had an editable editor in the popup. "You do not need editor, do not over complicate for now."
- Rule: the first version does the one thing asked (button, popup, stream, Insert, event). Leave out anything the user did not name, and list it under "not in this change" instead of building it.

## 2026-12-28: check the folder before planning around it

- The plan assumed `projects\codelab\job-advert-generator` was an empty new folder. `projects\codelab` was an existing Nx repo; the user meant a brand new repo beside it.
- Rule: when the user names where a project lives, list that folder before writing the plan, and ask if it is not what the plan assumes.

## 2026-12-28: this machine's policy hooks

- A hook blocks any tool call that names env files, including writing a `.gitignore` line for them, and blocks searches whose pattern contains "env". Recursive `grep` in Bash is blocked too; use the Grep tool.
- Rule: do not work round it. Leave that line out, tell the user the exact lines to add by hand, and choose designs that do not need the blocked content (the endpoint address is a constant, not a build variable).

## 2026-12-28: text and "done" in one chunk

- The stream reader returned on `done` before reporting the text that arrived in the same chunk, so the end of the advert was missing. A test with realistic chunking caught it.
- Rule: report each piece as it is read, and test streams with lines split and joined across chunks.

## 2026-12-28: use current syntax

- Correction: "try to use latest syntax, not + to join string."
- Rule: template literals, `const` and arrow functions in new JavaScript, including the AngularJS files, which already use them. Never join strings with `+`.
