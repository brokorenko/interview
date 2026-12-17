---
name: add-card
description: Use when the user asks to add new Java interview questions/answers to the flashcard deck (cards.md) for senior/architect interview prep. Knows the markdown card format and always asks which category to file the entries under.
---

# Add Card

Add new Java interview question/answer cards to `cards.md` in the project root.

## File format

`cards.md` is a UTF-8 markdown file. Each card is a YAML frontmatter block
followed by the answer body, and cards are separated by a `---` line:

````markdown
---
category: Java Core
question: What is the difference between `==` and `.equals()`?
---

Answer body in full markdown — headings, lists, code fences, tables, etc.

---
category: Concurrency
question: |
  Multi-line questions use a YAML block scalar (indented lines).
---

Answer body…
````

## Frontmatter fields

- `category` — group name (e.g. `Java Core`, `Concurrency`, `JVM & Memory`,
  `Spring`, `System Design`). Controls the category filter in the app.
- `question` — the card front (the question). Single line by default; use `|`
  plus indented lines for a multi-line question. Inline `code` and
  `**bold**` are allowed.

Everything after the closing `---` of the frontmatter, up to the next card's
opening `---`, is the answer (the card back). The answer supports full markdown:
headings, bullet/numbered lists, fenced code blocks, tables, blockquotes, links.

## Rules for the answer body

- Do **not** put a bare `---` on its own line inside an answer (it may be read
  as the next card separator). For a horizontal rule use `***` instead.
- `category` and `question` are required for every card.

## Workflow

1. Read `cards.md` and collect the existing categories: the distinct values of
   the `category` frontmatter field.
2. Ask the user which category to file the entries under. Use the `question`
   tool, presenting existing categories as options plus a way to name a new one.
3. Write one card per question provided, with a thorough, technically accurate
   answer aimed at a senior/architect Java engineer. Prefer code snippets,
   comparison tables, and explicit trade-offs over prose.
4. Append the new cards to the END of `cards.md`, preserving all existing
   content exactly. Keep one blank line between cards.

## Rules

- Only append; never rewrite, reorder, or delete existing cards.
- Keep each `question` concise (ideally one line) and each `category` consistent
  in spelling/casing with existing ones.
- Answers should be self-contained and reviewable without external links.
