# Family Planner

A wall-first family coordination app for a shared Android display, phones, and desktop browsers.

The product is built around one question:

> What does our family need to know or do right now?

## Status

The specification is committed and the first fixture-backed application slice is implemented. It includes the adaptive Today dashboard, responsive portrait/landscape navigation, focused Calendar, Tasks, Checklists, and Shopping views, and an installable PWA shell.

## Planning documents

- [Product requirements](docs/requirements.md)
- [Technical approach](docs/technical-approach.md)

## Working assumptions

- The primary wall device is a 14-inch Android tablet mounted in portrait orientation in the kitchen; the UI must also support landscape orientation.
- The application is an installable responsive web app rather than a native Android app.
- The wall display and personal devices share one household data set.
- The first release should be useful without AI, smart-home integration, or native mobile apps.

## Development

Docker is the only required development runtime. Node, pnpm, `node_modules`, and the pnpm package store live inside Docker; the host contains source files and the lockfile only.

Start the development server:

```sh
docker compose up --build
```

Then open <http://localhost:5173>.

Run validation inside the container:

```sh
docker compose run --rm web pnpm lint
docker compose run --rm web pnpm test
docker compose run --rm web pnpm build
```

The Compose configuration uses named volumes for dependencies and package caching. To deliberately reset those generated volumes, stop the project and remove its volumes before starting it again:

```sh
docker compose down --volumes
```
