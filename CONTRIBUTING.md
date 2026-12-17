# Contributing to Lapis

Thanks for wanting to help. Lapis is small, so the process is too.

## Who maintains it, and what to expect

Lapis is maintained by the repository owner. Replies and reviews are best effort, with no promised response time. Small, focused changes are the easiest to review and the most likely to be merged.

## Ways to help

- **Report a bug or share an idea:** open an [issue](../../issues/new/choose). Check the open issues first, and add to an existing one if it fits.
- **Fix something:** pick an issue (the ones labelled `good first issue` are a good start), say you are working on it in a comment, then open a pull request.
- **Improve the docs:** the README and the skill files in `_skills/` are as important as the code.

## Run it and the tests

You need Node 20.19 or newer and, to use the chat and skills, Claude Code signed in.

```bash
git clone https://github.com/mariojsoares-tech/lapis.git
cd lapis/.app
npm install
npm test
npx tsc --noEmit
```

Both commands must pass before you open a pull request. To see your change running, use the demo, which works on invented data and never touches your own workspace:

```bash
bin/lapis demo
```

Run that from the folder you cloned (the one that contains `bin/`).

## Making a change

1. Fork the repository and make a branch.
2. Keep the change focused: one fix or feature per pull request.
3. Add or update a test when behavior changes. Tests live in `.app/tests/`.
4. Describe in the pull request what changed and why. If it fixes an issue, write `Fixes #<number>` so the issue closes when it is merged.
5. Add a line under "Unreleased" in `CHANGELOG.md` if users will notice the change.

## What to keep out of the repository

- **Real company, customer or personal data.** Everything in `examples/` is invented. Keep it that way, and use made-up names and `example.com` addresses. A test scans the repository for this and fails the build if it finds a match.
- **Your own workspace** (`~/Lapis`) or anything copied from it.
- **Keys, tokens and passwords.** Lapis never needs them: it uses your own Claude Code login.

## Security

Lapis only listens on your own machine, and the tests check that every route refuses requests that do not come from it. If you find a way around that, please do not post it in a public issue. Open a [private security advisory](../../security/advisories/new) instead.

## Adding or changing a skill

See [`_skills/README.md`](_skills/README.md). If you only want to change a skill for yourself, run `bin/lapis customize <skill>`: your copy lives in your workspace and survives updates.

## License

By contributing you agree that your work is released under the [MIT License](LICENSE) that covers the project.
