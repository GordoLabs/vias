# ADR-0007: The platform is public under the Functional Source License

**Status:** accepted (2026-11-29)

## Context

This repository was private. Every app repository and every organization's fork pins a tag of it and checks it out in CI, so each one needed its own credential to read it, issued and revoked by us. The issue tracker's first pull requests failed for exactly that reason: the secret was never set. The code is not what we sell. We sell hosting and support, and the platform is how apps reach us. A public repository with no license grants nobody the right to use it, so going public needs a license in the same change.

Three things the license has to do: let our customers read and run the platform, let anyone else read and run it too, and stop a third party from offering it as a product or service of their own without our consent.

## Decision

- **The repository is public.** Apps and forks read it with no credential.
- **It is licensed under FSL-1.1-ALv2** (`LICENSE.md`), the Functional Source License with Apache 2.0 as the future license. Anyone may use, modify and redistribute the platform for any purpose except a Competing Use: a commercial product or service that substitutes for the platform, substitutes for a product or service we offer using it, or offers substantially the same functionality.
- **Hosting it as a competing service needs a commercial license from us.** That is the consent.
- **Each version becomes Apache 2.0 two years after we publish it.** The restriction covers current work, not the platform forever.
- **The license covers this repository.** An app repository chooses its own.

## Alternatives

- **Stay private and issue credentials.** Keeps the code closed, and makes us an access desk for every customer, fork and contributor.
- **Elastic License 2.0.** Bars offering the software as a hosted or managed service outright, with no expiry. Our customers build apps on the platform and may offer those apps to their own users as a service; that clause can be read to cover them. FSL bars only competing offerings, which is the line we mean.
- **Business Source License.** The same shape as FSL, with a grant we would have to write ourselves and a conversion of up to four years. More to get wrong, for nothing we need.
- **AGPL.** Open source, and allows anyone to host the platform so long as they publish their changes. It does not stop the thing we want stopped.
- **Apache 2.0 or MIT.** Simplest, and allows anyone to host it against us from the first day.

## Consequences

- No app, fork or CI job needs a token to read the platform. `PLATFORM_TOKEN` goes from the apps' workflows.
- The platform is source-available, not open source by the Open Source Initiative's definition. We say "source-available" or "Fair Source", never "open source".
- Everything ever committed here is public and stays so. History was scanned for secrets before the change; from now on nothing private is committed, including in issues, pull requests and CI logs.
- A version we publish today can be hosted by anyone under Apache 2.0 two years from now. What protects us then is being two years ahead, and the hosting and support around it.
- Contributions from outside need the right for us to license them this way, and to sell commercial licenses. A contributor agreement is needed before the first outside pull request is merged. Not written yet.
- "Competing Use" is the license's wording, not ours, and has not been read by a lawyer for our case. That review happens before we rely on it against anyone.
- Revisit if customers' own hosted apps turn out to sit close to the Competing Use line, or if the two-year conversion costs us more than the trust it buys.
