<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Git Workflow, Semantic Versioning & Release Rules

Follow these workflow and release rules for every change in this repository:

### 1. Branching & Default Branch
- The default branch is always **`main`** (or `master` if a repository uses `master`). **Never commit feature work or fixes directly to `main`.**
- Before editing code, always verify the active branch. If currently on `main`, pull the latest changes (`git pull --ff-only`) and create a dedicated branch first:
  - `feat/<slug>` — new features (e.g. `feat/pixel-otti-pet`)
  - `fix/<slug>` — bug fixes
  - `hotfix/<slug>` — urgent production fixes
  - `refactor/<slug>`, `chore/<slug>`, `docs/<slug>` — maintenance, tooling, or documentation
- Merge completed work into `main` using a no-fast-forward merge (`git merge --no-ff <branch>`) only after quality checks pass and the user approves.
- After merging and pushing `main`, delete the merged feature branch locally and remotely to keep the repository tidy.
- Never force-push (`git push --force`) to `main`.

### 2. Semantic Versioning (`MAJOR.MINOR.PATCH` — `x.y.z`)
Follow **SemVer 2.0.0** for every release:
- **MAJOR (`x.0.0`):** Breaking changes (incompatible API/schema/architecture changes) or the **first stable production release (`1.0.0`)**.
- **MINOR (`x.y.0`):** Backward-compatible new features.
- **PATCH (`x.y.z`):** Bug fixes, minor UI/UX polish, performance improvements, security fixes, or lightweight maintenance releases.
- **Pre-1.0 (`0.y.z`):** Before the first live production deployment, new features bump `MINOR` (`0.2.0`, `0.3.0`) and minor fixes bump `PATCH` (`0.1.1`). Promote to `1.0.0` on initial stable production launch.
- **Pre-release (optional):** Use suffixes such as `1.0.0-rc.1` or `1.0.0-beta.1` when staging pre-releases.

### 3. Conventional Commits
Write commit messages in English using Conventional Commits:
- `feat:` / `feat(<scope>):` → candidate for **MINOR** bump
- `fix:` / `fix(<scope>):` → candidate for **PATCH** bump
- `feat!:` or `BREAKING CHANGE:` footer → candidate for **MAJOR** bump
- `docs:`, `chore:`, `refactor:`, `style:`, `test:` → supporting changes
- Release commits must use: `chore(release): vX.Y.Z`

### 4. Release Checklist (Single Source of Truth)
Before merging and cutting a release:
1. Run verification checks on the feature branch (`npm run lint` and `npm run build` must both pass; run visual/browser QA for UI changes).
2. Propose the next version (`old -> new`) and commit/release summary to the user and wait for explicit approval.
3. After merging to `main`, keep version metadata synchronized across all three locations:
   - `package.json` and `package-lock.json` (`"version": "X.Y.Z"`)
   - `CHANGELOG.md` (Keep a Changelog format: `Added`, `Changed`, `Fixed`, `Removed` with `YYYY-MM-DD` date)
   - Annotated Git tag: `git tag -a vX.Y.Z -m "Release vX.Y.Z: <short summary>"`
4. Push `main` and the release tag (`git push origin main --follow-tags`).
