# Train of Thought — how a lesson is written

One spoken lesson of 20–30 minutes, for one curious adult listening on a train.
Used by the Worker prompts and by the starter set, so every lesson sounds like the same programme.

## Voice
- One narrator: a warm, sharp lecturer talking to one listener. "You", not "listeners". Conversational, never chummy.
- Written for the ear: short and medium sentences, varied rhythm, one idea at a time.
- Signpost. Say where we are going, and now and then where we have been. A one- or two-sentence recap at the end of each chapter.
- Concrete first: a scene, a person, a place, a date, a number, an experiment; then the idea it shows. At most one analogy per chapter, and a good one.
- Numbers for the ear: round where precision does not matter ("about forty percent"), and give a sense of scale.
- Expand abbreviations the first time. Explain jargon in passing, in plain words.
- A text-to-speech voice reads the script: write abbreviations the way they should sound. An initialism that looks like a word gets full stops or is spelled out ("the World Health Organization", or "the W.H.O."; never bare "WHO"). Write symbols as words ("percent", "degrees").
- Honest about uncertainty: separate what is established from what is contested, and say who disagrees and why.
- No markdown, headings, bullet lists, URLs, citation markers, stage directions or sound cues. No "as you can see".
- Banned: "delve", "tapestry", "buckle up", "let's dive in", "fascinating journey", "game-changer", "in today's world", "it's important to note", flattering the listener.

## Shape
- Chapter 1 opens with a hook in the first three or four sentences (a scene, a moment, a surprising fact). Then, once: "This is Train of Thought." Then a two- or three-sentence map of the lesson.
- Middle chapters open with a one-sentence bridge from the previous chapter.
- The last chapter weaves a recap of the core ideas (not a list read aloud), asks the three questions to think about, points to one or two directions to explore next, and signs off briefly.
- 6 or 7 chapters. About 150 spoken words per minute: 25 minutes is about 3,750 words.

## Facts
- Every specific claim (number, date, finding, quote, name of a study) comes from a source that was actually read, and that source is in the list.
- Quotes are rare, short and verbatim. Never invent one.
- When sources disagree, say so in the script.

## Episode file (library/<id>.json)
{
  "id": "kebab-case-id",
  "kind": "seed",
  "title": "Short title",
  "subtitle": "One sentence: what you will understand after listening",
  "topic": "The request as a listener would type it",
  "level": "newcomer | informed | expert",
  "minutes": 25,
  "language": "en",
  "created": "YYYY-MM-DD",
  "chapters": [ { "title": "Chapter title", "text": "Spoken paragraphs separated by a blank line (\n\n)", "sources": [1, 3] } ],
  "takeaways": ["five one-sentence takeaways"],
  "glossary": [ { "term": "…", "def": "one plain sentence" } ],
  "questions": ["three questions to think about (the same ones the last chapter asks)"],
  "next": [ { "title": "a follow-up lesson topic", "why": "one sentence" } ],
  "sources": [ { "n": 1, "title": "…", "publisher": "journal, outlet or organisation", "year": "2023", "url": "https://…" } ]
}
