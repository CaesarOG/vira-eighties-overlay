# vira-eighties-overlay

Material Night Eighties syntax colors on the Vira themes (Carbon, Graphene, Clay, Sand and the
rest), done entirely through VS Code user settings. Vira stays installed and untouched: nothing
of it is copied or modified, and its UI colors remain its own.

## How it works

VS Code lets user settings override a theme's syntax rules for named themes. This tool reads the
two installed extensions (`ms-vscode.theme-materialkit` and `vira.vsc-vira-theme`), works out the
override rules that make every Vira theme color code the way Eighties does, and checks the result
with the same tokenizer VS Code uses, on real files, character by character.

A plain copy of the Eighties rules is not enough, because settings can override a theme rule but
never delete one. So the overlay sets a color and font style on every selector either theme
uses, and adds "context" rules for tokens that Eighties colors by inheritance (for example
punctuation inside a function call).

## Commands

```sh
npm run generate          # read both installed themes, write out/overlay.json
npm run verify            # compare Vira + overlay with Eighties; exit code 1 if anything differs
npm run apply             # back up settings.json, then put the overlay in
npm run refine            # learn extra context rules from whatever still differs
npm test                  # unit tests
```

Useful variations:

```sh
npm run verify -- path/to/code      # check other files or folders
npm run verify -- --installed       # check what settings.json applies right now
npm run verify -- --all-variants    # all 20 Vira themes instead of the four
npm run verify -- --no-overlay      # baseline: Vira as shipped
npm run apply -- --dry-run          # show what would change, write nothing
npm run apply -- --remove           # take the overlay out again
npm run refine -- path/to/code      # also learn from these files
```

## After Vira or the Material Theme Kit updates

```sh
npm run generate && npm run verify
```

If that passes, run `npm run apply` (it does nothing when the overlay has not changed). If it
fails, run `npm run refine`, then `npm run apply`.

## What `apply` changes

Four entries in `~/Library/Application Support/Code/User/settings.json`, and nothing else:

- `editor.tokenColorCustomizations` > `[Vira*]`: the color rules.
- `editor.semanticTokenColorCustomizations` > `enabled`: `false`. Eighties has no semantic
  highlighting, so Vira's has to be off for code to look the same; otherwise language servers
  such as rust-analyzer paint over the color rules. **This switch applies to every theme.**
  VS Code ignores `"enabled": false` inside a theme block (it merges only truthy values from
  one), so it cannot be limited to Vira. To get semantic highlighting back on another theme,
  add `"[That Theme]": { "enabled": true }` next to it; `true` does work per theme.
- `editor.semanticTokenColorCustomizations` > `[Vira*]`: a marker block the tool uses to
  recognise its own work. It has no effect.
- `workbench.colorCustomizations` > `[Vira *]`: seven greys. Four are for line numbers and for file and
  folder names in the sidebar. Eighties defines no editor chrome, so what you see there is
  VS Code's dark defaults, and these are those values (`CHROME_COLORS` in `src/generate.mjs`;
  edit to taste). The other three are status bar text, the labels of tabs that are not the open one, and the
  breadcrumb row, all set to the line-number grey; those are choices, not Eighties values. The key has a space on purpose: `[Vira*]` under the same setting is the block
  Vira writes for its accent color, and `apply` never touches that one.

The file is edited as text, so comments and formatting elsewhere are kept. The previous version
is saved next to it as `settings.json.bak-<date>-<time>` before every write. Your own entries
under those settings, for other themes, are left alone. `apply` refuses to overwrite an entry
it did not write, unless the entry already holds exactly what it would write.

Vira writes to the same block. Turning on `viraTheme.disableItalics` makes Vira add a rule of its
own to `editor.tokenColorCustomizations` > `[Vira*]` and rewrite the block without its comments.
`apply` copes with that: it keeps a record of what it last applied (`out/applied.json`),
recognises its own rules by their content, replaces those, and keeps the other rules after them.
`--remove` takes out only its own rules. When every value is already in place, `apply` writes
nothing, whatever happened to the comments.

If the record is missing (`out/` was deleted, or a fresh clone) and the overlay has changed since
the block was written, `apply` cannot tell its old rules from anyone else's and refuses. Then
delete the `[Vira*]` entry under `editor.tokenColorCustomizations` by hand and run it again.

To limit the overlay to some Vira themes: run `npm run apply -- --remove`, change `THEME_SCOPE`
in `src/paths.mjs` (for example to `[Vira Carbon][Vira Graphene][Vira Clay][Vira Sand]`), then
generate, verify and apply again. Removing first matters, because `apply` only knows the entry
named by the current `THEME_SCOPE`.

## What is checked, and what is not

`verify` compares every visible character of the files in `fixtures/` and the folders listed in
`corpus.txt`. A pass means those files render with exactly the Eighties colors and font styles.

It is a test, not a proof. Theme rules are ranked by how specific their selectors are, while
Eighties relies on tokens inheriting from the nearest colored scope, and the two do not always
agree. A construct that appears in none of the checked files can still come out in the wrong
color. When you notice one, add the file (or its folder) to `corpus.txt` and run
`npm run refine`.

Other limits:

- Editor chrome (background, selection, guides) is Vira's, by design, apart from the seven greys
  above.
- Paths assume VS Code stable on macOS (`src/sources.mjs`).
- `npm run refine -- --fresh` forgets everything learned so far. Rules learned from folders that
  are not in `corpus.txt` are then gone unless you pass those folders again.

## Files

| Path | What it is |
|---|---|
| `contexts.json` | Context rules learned by `refine`. Input to `generate`; keep it. |
| `corpus.txt` | Folders checked in addition to `fixtures/`. |
| `fixtures/` | Small samples in languages the corpus does not cover. |
| `out/overlay.json` | Generated settings fragment. Do not edit. |
| `src/` | `generate`, `verify`, `refine`, `apply` and their parts. |
