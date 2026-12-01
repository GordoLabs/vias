# Decision records

One file per decision, named `NNNN-short-title.md`. A requirement links to one with `**Why:** ADR-NNNN`, and the spec check (rule S3) fails if the record does not exist. A decision that is reversed is replaced: the old record is deleted or rewritten in place, so every record here is in force. Git history keeps what it used to say. A record that belongs to an app lives in that app's repository, which is why a number can be missing here (ADR-0004 is in `GordoLabs/issue-tracker`). Before deleting a record, move or remove every `**Why:**` link that points at it.

| ID                                                           | Decision                                                                                   |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| [ADR-0001](0001-the-platform-cli-is-one-rust-binary-pinned-by-checksum.md) | The platform's own CLI is one Rust binary, `vias`, which a fresh clone, the git hook and CI build from source or download pinned by checksum |
| [ADR-0002](0002-one-language-neutral-boundary-lint-first.md) | One language-neutral boundary lint first; per-language lints arrive with the templates     |
| [ADR-0003](0003-spec-and-change-file-format-details.md)      | Spec and change file format details that Spec Check Rules left open                        |
| [ADR-0005](0005-one-repository-per-app-and-per-organization-this.md) | One repository per app; an organization gets an app as a fork it can run without us; this repository is the platform |
| [ADR-0006](0006-core-auth-ships-a-basic-built-in-authenticator.md) | Core auth ships a basic built-in authenticator on Better Auth; SSO and advanced auth stay with providers |
| [ADR-0007](0007-the-platform-is-public-under-the-functional-source-license.md) | The platform is public under the Functional Source License (FSL-1.1-ALv2) |
| [ADR-0008](0008-one-catalog-lists-every-repository-the-stack-is.md) | One catalog lists every repository the stack is built from; open source changes go upstream first and forks are kept by the fork machinery |
| [ADR-0009](0009-every-app-is-ai-native-its-contract-is.md) | Every app is AI-native: its contract is also an MCP server and a CLI, its users get skills, and an agent acts as the signed-in user |
| [ADR-0010](0010-every-cli-is-rust-released-for-linux-macos-and.md) | Every CLI we ship is Rust, one binary per app whatever its backend language, released for Linux, macOS and Windows |
