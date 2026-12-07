# pi-no-preload-leak

Keeps `LD_PRELOAD` out of the processes [Pi](https://pi.dev) spawns.

## Why

Wrapping a binary to preload a different allocator is normally done with a shell
wrapper that exports `LD_PRELOAD`:

```sh
# bin/pi
export LD_PRELOAD=/nix/store/…-jemalloc/lib/libjemalloc.so.2
exec /nix/store/…-pi/bin/.pi-wrapped "$@"
```

That variable is inherited by every child, and children never asked for it. Two
ways that goes wrong:

- A binary linked against a differently prefixed jemalloc breaks. `difftastic`
  needs `_rjem_*`; the preloaded library has the same soname, so the dynamic
  linker considers the dependency satisfied and then fails at the first call:
  `undefined symbol: _rjem_malloc`. Any `git diff` that goes through it dies.
- A runtime that manages its own heap can crash. `nix` core-dumped for me while
  unpacking a flake input with the preload inherited.

Neither failure looks like an inherited environment variable, which makes it a
bad afternoon.

## What it does

When Pi starts, the extension deletes `LD_PRELOAD` from Pi's own environment:

```ts
delete process.env.LD_PRELOAD;
```

Pi was already loaded with the preload, so it keeps the allocator it was started
with. Everything spawned afterwards — `bash`, git, language servers, subagents,
interactive shells — starts clean. Nothing else is touched.

One line is shown once per process so the scrubbing is visible rather than
mysterious:

```
no-preload-leak: dropped LD_PRELOAD from the environment spawned tools inherit
```

## Install

```sh
pi install git:github.com/Dev380/pi-no-preload-leak
```

To try it for one invocation without adding it to `settings.json`:

```sh
pi -e git:github.com/Dev380/pi-no-preload-leak
```

## Verify

Ask Pi to run a command that prints its environment:

```sh
pi -e git:github.com/Dev380/pi-no-preload-leak -p 'run `env | grep LD_PRELOAD` and paste the output'
```

With the extension loaded the command prints nothing. Without it, it prints the
library your wrapper exported.

## Limits

- It only removes the variable. If the child genuinely needs a preload, it is
  gone — scope the wrapper to the binary instead.
- Only processes spawned after the extension loads are affected. Pi itself stays
  preloaded, by design.
- Other programs need their own fix. Emacs, for example, can drop it from its
  children with `(setenv "LD_PRELOAD")` in `early-init.el`.

## Development

```sh
npm install
npm test      # node --test
npm run check # tsc --noEmit
```

## License

MIT