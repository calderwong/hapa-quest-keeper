# Publication Boundary

Generated: 2026-06-01T06:27:37.808Z

This GitHub repository carries a source-only package for `hapa-quest-keeper`.

## Included

- Source code, docs, protocol/config fixtures, package metadata, and source-safe UI files from the reviewed source package.
- This boundary note, which replaces local absolute snapshot metadata for GitHub-facing review.

## Excluded

- Live databases and SQLite sidecars.
- Local token, env, credential, and key files.
- Live board event data and runtime artifacts.
- Generated media exports, model/training outputs, dependency folders, and vault payloads.

## Gates

- Code and documentation sync to GitHub with every commit, without a gate. What is listed as excluded above is data and stays. The rule: [Code, documentation and data](https://github.com/calderwong/hapa/blob/main/docs/CODE_DOCS_AND_DATA.md).
- Keep companion payloads in `hapa-vault`.
