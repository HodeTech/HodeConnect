# HodeConnect repository instructions

Read [CONTRIBUTING.md](CONTRIBUTING.md), [current work](docs/roadmap/README.md) and the relevant phase before modifying the service. Add or update a task and record each development in its phase directory. Keep links to source, tests, change impact, verification environment, remaining evidence and rollback. Update affected integration guides, contract examples, acceptance rows and [release notes](CHANGELOG.md) in the same change.

Use the [local checks](docs/engineering/delivery.md). Distinguish implemented local behavior, provider qualification and production approval. Do not infer a live connection from a mock. Default to synthetic offline delivery. Never commit credentials or private recipient data.
