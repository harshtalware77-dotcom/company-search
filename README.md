# FileSure company search

A static company directory using the provided companies.csv. The records are fictional.

## Run locally

From this folder, run:

    python -m http.server 8765

Open http://localhost:8765. Opening index.html directly from disk will prevent the CSV fetch in many browsers.

## Test search

    node tests/search.test.js

In this Windows workspace, Node needed the following flags:

    node --preserve-symlinks --preserve-symlinks-main tests/search.test.js

Try a company number, a previous name such as Everline Foods, or a misspelling such as Vasundhra. Select a state or status and check the URL. Use Show more results to load another batch.

## Files

- index.html contains the page structure.
- styles.css controls the layout, colours and responsive styling.
- search.js normalizes words, compares spellings and sorts matches.
- app.js loads the CSV and updates the page, filters and URL.
- tests/search.test.js checks the search functions.

## Vercel

Import this folder as a project in Vercel. Choose the Other framework preset, leave the build command empty and use the project root as the output directory. Deploy the static files together so companies.csv is served alongside index.html. No environment variables are needed.

## Search behaviour

A company number wins first. Exact names and prefixes come before unordered word matches and close spellings. Within a match tier, current names come before previous names. Private and Limited are expanded from their abbreviations and ignored for most comparisons. Short words require an exact match in the word comparison. Longer words allow one or two edits, including adjacent swaps. Company numbers distinguish records with identical names.
