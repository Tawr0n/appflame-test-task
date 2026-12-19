# Repository rulesets

GitHub does not read these files by itself. Each JSON file is the
request body of the
[repository rulesets API](https://docs.github.com/rest/repos/rules)
and is applied by hand. Keep the file and the live ruleset in step:
change the file in a pull request, then apply it.

`main.json` protects `main`: changes only through a pull request,
squash or rebase merge (no merge commits), the CI `check` job required
and up to date with `main`, no force pushes, no deletion, no bypass.

Create the ruleset once:

```bash
gh api --method POST repos/{owner}/{repo}/rulesets --input .github/rulesets/main.json
```

Update it after a change to the file (`POST` again would create a
second ruleset):

```bash
id=$(gh api repos/{owner}/{repo}/rulesets --jq '.[] | select(.name == "main") | .id')
gh api --method PUT "repos/{owner}/{repo}/rulesets/$id" --input .github/rulesets/main.json
```

The required check is matched by its name, `check`, the job id in
`.github/workflows/ci.yml`. Renaming that job, or giving it a `name:`,
blocks every pull request until this file is updated too.
