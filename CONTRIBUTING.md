# Contributing

Thanks for wanting to help. This is a small project, so the process is light.

## Setup

You need [Bun](https://bun.sh) 1.4.4 (the version the Docker image and CI use).

```sh
bun install
bun test
bun run check-types
bun run lint
bun run format        # check only; `bun run format:fix` rewrites files
PUBLIC_URL=http://localhost:3010 bun run dev
```

All four checks must pass before a pull request is merged. CI runs them, plus a Docker build.

## Guidelines

- **Keep pull requests small** and about one thing. Open an issue first for anything larger than a fix.
- **Add a test** when you fix a bug or change behaviour. Tests use `bun:test` and live next to the code (`*.test.ts`).
- **Protocol stability.** Routes, limits, response shapes and error messages are used by the client. Changing them needs a matching client change and, for breaking changes, a new protocol version.
- **Migrations are append-only.** Never edit a shipped migration in `src/db/database.ts`; add a new one at the end.
- **TypeScript strict.** Avoid `any` and type assertions; use types, schemas (zod) and narrowing. Throw the error classes from `src/errors.ts`.
- **No new dependency** without a good reason.

## Commit messages

Use conventional commits: `type(scope): description`, for example `fix(auth): refuse an expired sign-in code` or `docs(hosting): explain restores`. Common types: `feat`, `fix`, `docs`, `test`, `refactor`, `build`, `ci`, `chore`.

## AI assistance

AI tools are welcome, but you own what you submit: understand it, test it, and be able to change it on review. If a pull request involved significant AI help, say so in its description with one line:

```
AI assistance: used <tool> for <what it helped with>
```

## License

By contributing, you agree that your contributions are licensed under GPL-3.0-or-later, like the rest of the project.
