# Studio workflow

## Find, audition and version a choice
A slot describes a purpose such as a quiet reply cue rather than “audio file.”
Shortlist first rejects assets pending review, retired assets, incompatible
platform or commercial-use declarations, wrong media type, and missing/excess
duration when the brief imposes one. It then ranks on exact matching normalized
tags (at most five distinct assets), showing matched tags and a human-curated
listening or viewing note. Do not treat this score as aesthetic judgment.
If a result is thin, inspect catalog tags and deliberately broaden the creative
terms, not the rights/format constraints. Feedback from an actual cut belongs
in the notes for that asset, not just in a chat.

Every approved object has an ID, version, preview link, provenance, allowed
targets, checked byte identity, notes, and a status. Live preview requires
the same Drive access as download. Keeping a file ID in Git does not expose
its contents publicly but do not make this catalog public without review.

## Intake and review
1. Retain the original plus any source recipe that carries creative intent.
   Use separate entries for master and derivatives, with a derivation ref and
   explanation. Explicitly record generator/tool, inputs (without secrets),
   source page/version, AI disclosure considerations and review notes where
   applicable. Archive raw takes selectively; unreviewed media is not a default
   recommendation.
2. Pick a stable slug and the next version. Name the new immutable file
   SLUG--vN.EXT. Upload as a **new file** to the private warehouse (Drive
   connector or rclone copyto --immutable). Check the returned parent, size,
   SHA-256 or independently re-download and verify bytes. Do not replace the
   old file or rely on revision retention.
3. Prepare a JSON draft along the lines of examples/intake-draft.json. Set
   file.driveId to the returned ID and file.name to the warehouse name. Use
   the explicit source and license actually verified; mark rights unknown if
   not resolved, regardless of a “free” label.
4. Run node src/cli.mjs register DRAFT LOCAL_FILE. It computes the byte hash
   and adds the next version in review. Run npm test and inspect the Git diff.
   Intake edits are serialized: review the current Git branch before commit
   and resolve duplicate version registrations by renumbering one draft,
   never by deleting the already referenced bytes.
5. An authorized reviewer checks playability, artistic role, provenance, usage
   and credits. Then run node src/cli.mjs approve SLUG@N 'what was verified'.
   Reference and retire are explicit statuses; retiring removes an item from
   new picks but keeps immutable old bytes for existing locked packs. Never
   silently supersede a frozen version. If rights change, re-review publication
   even when the pack can be reconstructed.

## Operate
A private Drive folder can be read through a connected app, Google Drive's
authorized UI, or rclone with independently configured credentials. The CLI
does not set up OAuth or copy authentication from another environment.
On Windows, use the same Node commands; the optional example renderer needs
Bash, FFmpeg with librsvg/drawtext, and x264. It is evidence, not a Factory
runtime dependency. Use the exact output directory basenames speaking and
explainer with scripts/render-example.sh.

Do not run cloud sync or bulk deletion. Use one folder cache or pack per
production run, and keep generated builds and credentials out of Git. For
a future high-volume studio, add preview caching or catalog indexing only
after measuring the problem. Current evidence is small-file transport, not
a performance claim for 5 TB or an SLA.

## Browsable Drive layout
Browse by media family under Audio, Visual, Graphics, Typography, or Motion and
Recipes. Keep work awaiting review in Intake and Review; promote the same Drive
file (never re-upload it) into its category shelf at approval. Keep superseded
versions in their family shelf for locked work. Filename, Drive ID and hash stay
fixed when moving. The optional rclone pack reads current shelf placement from
the catalog, including for existing locks, and still verifies every byte.
Extract a pack from a lock by downloading its files by ID to a flat local cache
if the current catalog is unavailable.
