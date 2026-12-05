# Sūtra lookup data

`sutras.json` contains sūtra numbers, Sanskrit text and search romanization from
[Ashtadhyayi.com’s public data repository](https://github.com/ashtadhyayi-com/data),
specifically `sutraani/data.txt`, retrieved on 2026-09-29.

The source README permits reuse with appropriate credit. The in-app lookup
credits Ashtadhyayi.com and links every inserted sūtra to its source page.
`sutra-meanings.json` contains the concise Sanskrit `sa` field from
`sutraani/sutrartha.txt`, with source markup converted to plain text. When that
field is empty, it uses `sutraani/kashika.txt`, explicitly prefixed `काशिका —`
in inserted content. The `sources` map records which source each entry uses.
Extended explanations (`sd`) are not included. If neither source has an entry,
the lookup inserts the sūtra alone and reports the missing explanation.

To refresh the catalog, run `node scripts/update-sutra-catalog.mjs`.
To refresh concise meanings, run `node scripts/update-sutra-meanings.mjs`.
