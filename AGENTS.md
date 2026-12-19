# appflame-test-task

Test task for Appflame: a small backend service with a REST API.
See `TASK.md` for the full brief.

## Commit convention

[Conventional Commits 1.0](https://www.conventionalcommits.org/en/v1.0.0/):

- Subject: `type(scope?): subject`, where type is one of `feat`, `fix`,
  `docs`, `style`, `test`, `refactor`, `chore`, `build`, `ci`.
- English, imperative mood, no trailing period, at most 72 characters.
- The body explains _why_, not what.
- A pull request holds one logical change and stays small. Split a large
  feature into several pull requests rather than one large commit.
- The author picks the merge method and names it in the PR body as
  `Merge: squash` or `Merge: rebase`. Merge commits are not used.
  - **Squash** when the PR is one change and its commits are only work
    history (review fixes, lint fixes). The PR title becomes the commit
    subject on `main` and follows the same subject format.
  - **Rebase** when the PR holds several steps that each make sense, and
    could be reverted, on their own. Every commit then follows this
    convention and passes the tests by itself
    (`git rebase -x 'pnpm test' origin/main`). Review fixes are folded into
    the commit they fix (`git commit --fixup <sha>`, then
    `GIT_SEQUENCE_EDITOR=: git rebase -i --autosquash origin/main`), never
    added on top.
- Commits made with AI help end with a `Co-Authored-By: Claude …` trailer.
- History before this rule is left as-is; never rewrite it.
- Every change reaches `main` through a pull request, docs and ADRs
  included.

## Architecture note

`ARCHITECTURE.md` (Ukrainian) is the source; `ARCHITECTURE.en.md` and
`ARCHITECTURE.es.md` are its translations. A change to `ARCHITECTURE.md`
updates both translations in the same PR, with the same section order.
Run `scripts/check-architecture.sh` after changing any of them.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues (Tawr0n/appflame-test-task). Before any `gh issue` command, read `docs/agents/issue-tracker.md`: plain `gh issue view` prints nothing off a TTY.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
