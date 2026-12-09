# ZadLoop provider quota

See how much of each linked LLM provider's plan is left, right in the ZadLoop sidebar.

- **Sidebar widget** — one column per provider (up to four per row; more providers add rows) with two bars: the 5-hour window on top and the weekly window below. Each bar shows what is **left** and shifts from green through yellow to red as it runs out.
- **Hover card** — every window with the exact percentage left and when it resets.
- **Quota page** — click the widget for a full page with every provider, plan, and balance.
- **Agent tool** — `provider_quota` lets the agent read the same numbers, so you can just ask "how much quota do I have left?".

| Provider | What is shown |
|---|---|
| Claude (Pro/Max sign-in) | 5-hour and weekly windows, per-model weekly windows, extra usage |
| ChatGPT / Codex (sign-in) | short and long windows, plan, credits |
| Grok (SuperGrok / X Premium sign-in) | weekly usage pool |
| OpenRouter (API key) | key usage and remaining credit |
| DeepSeek (API key) | account balance |

Every provider route you configured is read, including second accounts of the same provider. A name you give a provider in Settings is the name the widget shows.

## Install

In ZadLoop, open **Plugins → Add plugin → Install a third-party plugin** and enter:

```
https://github.com/ahmed-khaled-z/zadloop-quota
```

## How it works and privacy

The plugin reads the credentials ZadLoop already stores for each provider and asks that provider's own usage endpoint. Tokens never leave the ZadLoop Host process, and nothing is sent to any third party. If a sign-in token has expired, the plugin renews it the same way ZadLoop does before a model request.

Readings are cached for three minutes. When a provider rate-limits the read, the last good reading stays on screen and that provider is not asked again for five minutes.

## Limitations

- The Claude, Codex, and Grok usage endpoints are the ones their own CLIs use; they are **not officially documented** and can change without notice.
- Since December 2026 xAI can return the weekly period without a usage figure. Grok then shows a note instead of bars.
- Hiding the panel's text label under the widget relies on the sidebar's current markup. If a ZadLoop update changes it, the label reappears; nothing breaks.

## Requirements

ZadLoop (DSH) `0.2.2-rc.1` or newer.

## License

[MIT](LICENSE)
