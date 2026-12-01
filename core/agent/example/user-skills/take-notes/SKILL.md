---
name: take-notes
description: Write down and find a person's notes in the notes app. Use when the person asks to note something, to find a note, or to pin one.
---

# Take notes

1. To write a note, call `create_note` with a short title and the text as the body.
2. To find a note, call `list_notes` and match on the title. Read it with `get_note`.
3. Pin a note with `set_pinned` only when the person asked for it.
