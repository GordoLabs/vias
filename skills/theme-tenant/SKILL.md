---
name: theme-tenant
description: Brand a tenant by setting its design tokens (colors, type, logo, density), with no component code changes. Use when a tenant needs its own look, or when its brand changes.
metadata:
  tiers: tenant
  priority: P0
---

# Theme a tenant

A theme is a set of token values. Core ui-kit owns the token names; the tenant only sets values.

## Steps

1. Run `place-change`. A theme is always the tenant tier. If the request needs a component to gain, lose or move something, that part is `customize-component`, not a theme.
2. Collect the brand inputs from the person asking: colors, typefaces, logo files and density (how tightly the screens are spaced). Do not guess a brand color from a screenshot or a name. If an input is missing, ask.
3. Read the token names the tenant may set: the "Extension points" section of `core/ui-kit/AGENTS.md` and its `contracts/`. `core/ui-kit` is a placeholder and defines no tokens yet. Until it does, a tenant may keep a stand-in token file as `place-change` step 6 allows: under the tenant's `internal/`, listed in its `AGENTS.md` as a stand-in for `core/ui-kit`, recorded with `write-adr`.
4. Write the requirement in the tenant's `SPEC.md` with `write-spec`, starting `proposed`. State what must hold, not the values: "Every screen uses the tenant's brand tokens and its logo", not a list of hex codes.

   ```bash
   node skills/write-spec/scripts/next-id.ts tenants/issue-tracker
   ```

5. Set the values in the tenant's theme, in one file. No theme file format exists yet (`create-tenant` writes none), so until `core/ui-kit` defines one, the stand-in token file from step 3 is the theme file.
   - **Colors:** map each brand color onto an existing token by its role (background, text, primary action, danger). Set the light and dark values if the ui-kit has both.
   - **Type:** the font families and the scale tokens. Add the font files to the tenant, with a license that allows shipping them.
   - **Logo:** the logo files and the token or config entry that points at them.
   - **Density:** the spacing scale tokens. Do not set padding on individual components.
6. If a brand need has no token (a second accent color, a logo variant), stop. The token is a new extension point in Core ui-kit, which is its own change in that tier (`add-extension-point`). Do not add a tenant-only token name and do not override a component's styles to get the effect.
7. Check accessibility. Every text and background pair the tokens produce must keep enough contrast to read, and focus must stay visible. The stack does not name the accessibility tool yet, so compute the contrast of each pair by hand. If a brand color fails, tell the person and agree an adjusted value. Do not ship it failing.
8. Look at the result on real components: the Storybook stories under the tenant's theme, and one tenant screen. Storybook is not set up in this repository, so until it is, check a tenant screen only.
9. Add a golden test under the tenant's `tests/golden/` with the ID in its title, `test("[ISSUES-R021] every screen uses the tenant's brand tokens and logo", ...)`. It asserts that the theme sets every token the ui-kit requires and that the logo file exists; once a screen exists, a Playwright test asserts the page carries them. The runner must write JUnit XML into `.reports/junit/`. Root `pnpm test` runs only the check CLI's tests today, so add the tenant's runner to it in this change. When the test passes, set the requirement to `active`.
10. Run `update-context`: name the theme file in the tenant's `AGENTS.md`.
11. Finish with `run-checks`.

## Never

- Change component code, or any file outside the tenant, to apply a theme.
- Write a color, font or spacing value anywhere except the tenant's theme file.
- Invent a token name the ui-kit does not define.
- Ship a theme whose text contrast fails because the brand color "has to" be used.
