# Release process

Pushing a version tag triggers a GitHub Actions workflow that creates a GitHub Release. Publish the verified archive to npm separately under the public package name `@jellydai/wp-ts-sdk`. The commands below use 2.0.0 as an example. Substitute the new version throughout.

## 1. Prepare the package

On `main`, review the pending changes and check the remote URL. Run `npm ci`, then run `npm version 2.0.0 --no-git-tag-version` if the version still needs to change to update the manifest and lockfile together. Update the README and usage guide for the new version.

```sh
npm run release:prepare
npm publish ./release/jellydai-wp-ts-sdk-2.0.0.tgz --access public --dry-run
```

The preparation script installs the archive offline in a temporary consumer project, compiles a strict TypeScript example and runs it against a mock response. Review the file list and `release/SHA256SUMS`. The build clears `dist/` before compiling. Check that the archive contains the MIT license and all three entry points with their type declarations. Exclude tests, account data and development scripts.

## 2. Push the release commit and tag

Stage and review the source, tests, documentation and version files. Commit the changes and push the branch.

```sh
git diff --cached --check
git commit -m "release: publish WordPress TypeScript SDK 2.0.0"
git push -u origin main
```

Once [CI](https://github.com/GuodongDai2113/wp-ts-sdk/actions/workflows/ci.yml) passes, create an annotated tag on the verified commit.

```sh
git tag -a v2.0.0 -m "wp-ts-sdk 2.0.0"
git push origin v2.0.0
```

The [release workflow](https://github.com/GuodongDai2113/wp-ts-sdk/actions/workflows/release.yml) repeats verification on Linux and Windows, checks the tag against the package version, then builds and verifies the archive. GitHub generates release notes when the workflow creates the release.

## 3. Publish to npm

Download the archive and `SHA256SUMS` from the same GitHub Release into an empty directory. On Linux, run `sha256sum --check SHA256SUMS`. In PowerShell, compare the output of `Get-FileHash .\jellydai-wp-ts-sdk-2.0.0.tgz -Algorithm SHA256` with the checksum file.

Publish the verified archive from that directory using an account with permission to publish under `@jellydai`. Run `npm login` if needed.

```sh
npm whoami
npm publish ./jellydai-wp-ts-sdk-2.0.0.tgz --access public
npm view @jellydai/wp-ts-sdk@2.0.0 version dist.integrity
```

Confirm that the registry version and integrity digest match the publish output. Use a new version for fixes to a published release.
