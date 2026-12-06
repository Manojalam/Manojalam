# Sūtra lookup data

`sutras.json` contains sūtra numbers, Sanskrit text and search romanization from
[Ashtadhyayi.com’s public data repository](https://github.com/ashtadhyayi-com/data),
specifically `sutraani/data.txt`, retrieved on 2026-09-29.

The source README permits reuse with appropriate credit. The in-app lookup
credits Ashtadhyayi.com and links every inserted sūtra to its source page.
`siddhanta-kaumudi-openings.json` supplies the default sūtrārtha from
[`sutraani/kaumudi.txt`](https://github.com/ashtadhyayi-com/data/blob/master/sutraani/kaumudi.txt).
Each entry contains only the first complete sentence or explicit line of the
Siddhānta Kaumudī commentary, with display markup and reference IDs removed.
Dedicated dhātupāṭha introduction lines marked by `{$...$}` are skipped before
extracting the commentary. Quoted Sanskrit and vārttika text are retained.
Whitespace is normalized; further commentary and examples are not appended.

The upstream data has 3,983 sūtra IDs, of which 34 have empty Kaumudī entries.
The generated dataset therefore contains 3,949 openings. Missing entries remain
missing; Kāśikā and other explanations are not substituted. Openings that are
contextual or consist of an example are kept as written in the source.

`sutra-meanings.json` (the earlier concise `sa` field from `sutraani/sutrartha.txt`)
and `kashika-openings.json` (the earlier Kāśikā first-sentence dataset) are retained
for compatibility. They are not the default sūtrārtha source.

To refresh the catalog, run `node scripts/update-sutra-catalog.mjs`.
To refresh Kaumudī openings, run `node scripts/update-sutra-meanings.mjs`.
To verify extraction, run `node --test scripts/lib/siddhanta-kaumudi-opening.test.mjs`.
