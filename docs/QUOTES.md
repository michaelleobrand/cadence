# Quotes on the Study page

The Study page shows one short quote under the session plan. The list lives in
`src/content/quotes.ts` and the picking logic in `src/content/quotePicker.ts`.

## How a quote is chosen

- **By moment.** `moodsFor()` matches the timer: `start` and `curiosity` before a
  session, `focus`, `persist`, `curiosity` and `mistakes` while it runs, `persist` and
  `rest` when paused, `rest` on a break and `done` just after finishing. `fun` lines
  mix in everywhere.
- **No repeats.** `pickQuote()` draws from a shuffled bag remembered in
  `localStorage` (`cadence.quotes.seen.v1`), so a student sees every quote for that
  moment before any comes back. The shuffle button skips to the next one.
- **Fits the space.** `RotatingQuote` measures the room it has. When a long quote
  doesn't fit it switches to a compact style, then to a shorter quote (70 characters or
  fewer), and only hides the quote when even that won't fit.

## The rule for adding one

Every quote must be traceable to a real work, letter, speech or interview, and the
`source` field must name it closely enough that someone could check it.

- Use the wording from the source. Translations say `(trans.)` in the source.
- Lines spoken by characters are credited to the character's author or the character,
  with the work named (for example Sam Gamgee in *The Lord of the Rings*, Yoda in
  *The Empire Strikes Back*).
- `role` is two to four plain words that tell a 16 year old who the person was.
- Keep it short. Under 140 characters reads best; under 70 also works in the compact
  layout on small screens.
- Give it one or more `moods`, and a unique `id` (`author-keyword`).
- Run `npm test` afterwards.

If a popular wording can't be traced, or belongs to someone else, leave it out. Quote
Investigator and Wikiquote's "Disputed" and "Misattributed" sections are good places to
check.

## Left out on purpose

These are often shared as study quotes but can't be traced to the person usually named.

| Popular wording | Usually credited to | What we found |
|---|---|---|
| "Insanity is doing the same thing over and over and expecting different results." | Albert Einstein | Not in his writings. The earliest known print is a 1981 Narcotics Anonymous text. |
| "If you can't explain it simply, you don't understand it well enough." | Albert Einstein | No source in his work or interviews. |
| "Everybody is a genius. But if you judge a fish by its ability to climb a tree…" | Albert Einstein | Appears decades after his death, with no source. |
| "Education is not the filling of a pail, but the lighting of a fire." | W. B. Yeats | Not found in Yeats. The idea is Plutarch's, from *On Listening to Lectures*. |
| "Tell me and I forget, teach me and I may remember, involve me and I learn." | Benjamin Franklin | Not in Franklin's writings; a loose modern paraphrase of older Chinese sayings. |
| "Success is not final, failure is not fatal: it is the courage to continue that counts." | Winston Churchill | Not found in his speeches or writings; the Churchill archives list it as misattributed. |
| "Live as if you were to die tomorrow. Learn as if you were to live forever." | Mahatma Gandhi | No source in his collected works; older versions predate him. |
| "It always seems impossible until it's done." | Nelson Mandela | No speech or text found. |
