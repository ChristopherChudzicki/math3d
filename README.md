# Math3d

[Math3d](https://www.math3d.org) is a 3D graphing calculator for the web. Use it to create, animate, and share three-dimensional mathematical scenes. It's free, and you don't need an account.

This repository is its source code. The previous version, [math3d-react](https://github.com/ChristopherChudzicki/math3d-react), is no longer maintained.

## Development

You'll need [Docker](https://docs.docker.com/get-docker/), [nvm](https://github.com/nvm-sh/nvm), and [just](https://github.com/casey/just). Then:

```bash
# Once:
nvm install             # Node, at the version in .nvmrc
npm install -g corepack && corepack enable   # Yarn
touch .env              # your local settings; must exist, can be empty
just be setup_python

# Frontend and backend:
just start
```

The site runs at http://math3d.localhost:3000. [docs/development.md](docs/development.md) covers the rest: environment variables, signing in, tests, and dependencies.

## License

MIT — see [LICENSE](./LICENSE).
