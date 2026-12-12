# Odysseus Media Storage

Independent studio asset warehouse for Media Factory. The Git repository is the
catalog, decision trail, and tool; private Google Drive stores the original
bytes. Use the two example briefs as cross-genre templates, not as publishing
plans. See [operator workflow](docs/warehouse.md) and [source review](docs/sources.md).
See also [Studio Library 02](docs/collections/studio-library-02.md) for the expanded source collection.

## Start with an actual brief

Requires Node.js 24. No npm dependencies. JSON is the interface so automation
can feed it directly. An existing configured rclone remote is optional.

    npm test
    node src/cli.mjs validate
    node src/cli.mjs shortlist examples/speaking.json
    mkdir -p out
    node src/cli.mjs lock examples/speaking.json examples/speaking-picks.json out/speaking.lock.json

Open the private Drive previews emitted by the shortlist, audition candidate
files at the intended size or loudness, then replace the example selections
with your own explicit asset versions. Save the lock alongside the production
record, not the catalog checkout. For transport, use the private Drive files
listed in the lock and either:

    node src/cli.mjs pack out/speaking.lock.json out/speaking --local downloaded
    node src/cli.mjs pack out/speaking.lock.json out/speaking --rclone 'studio:Odysseus Media Storage'

Choose one command, not both. Existing targets are refused. Pack verifies each
file's bytes before publishing any output. It emits ASSETS.lock.json, credits,
third-party notices where applicable, and local files for the renderer.
Drive folder: https://drive.google.com/drive/folders/19-wmoj0mQBGI8gntv_MCyli-Mm122bLs

## Write access

A connector or preconfigured Drive remote for one human/agent never grants
access to another. Use the authorized account and download without making
links public. Credentials belong outside the repository. To add an asset,
follow [intake and review](docs/warehouse.md#intake-and-review). Production
renderers do not talk to Drive. Do not use an rclone sync or delete operation.

Upstream harness MIT notice is in LICENSE; imported asset licenses stay
separate in licenses/. Original media is kept in the private Drive and is not
licensed by the harness notice.
