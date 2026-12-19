# apfel-home-assistant
### Local LLM for Home Assistant, powered by Apple Intelligence on a Mac

Homebrew wrapper around [apfel](https://github.com/Arthur-Ficial/apfel), pre-configured as a
conversation backend for [Home Assistant](https://www.home-assistant.io/) via the
**Extended OpenAI Conversation** integration.

> [!NOTE]
> You can also use your Mac's on-device speech-to-text model as the STT stage of a Home Assistant voice pipeline.
> See [wyoming-apple-stt](https://github.com/FI-153/wyoming-apple-stt) to integrate it.

## Examples
|   |   |   |
|:-:|:-:|:-:|
| <img width="300" alt="example1" src="https://github.com/user-attachments/assets/6ed35be2-ae14-4436-a214-38f3ff097514" /> | <img width="300" alt="example2" src="https://github.com/user-attachments/assets/11d4ae41-528d-451f-a95e-3170ab57ed8d" /> | <img width="300" alt="example3" src="https://github.com/user-attachments/assets/c037124e-b53a-48df-b9d5-a00db50cac06" /> |
| <img width="300" alt="example4" src="https://github.com/user-attachments/assets/c3b77e4b-31fd-4371-ad0e-6a174efd1b31" /> | <img width="300" alt="example5" src="https://github.com/user-attachments/assets/a619d47a-1c3f-4ee7-bff6-9129512badbb" /> | <img width="300" alt="example6" src="https://github.com/user-attachments/assets/f17de49f-7018-4e3f-b111-d5531682ee1c" /> |

## Requirements

- macOS 26 (Tahoe) or later on Apple Silicon (M1+).
- Apple Intelligence enabled in **System Settings → Apple Intelligence & Siri**.
- [Home Assistant](https://www.home-assistant.io) able to reach the target Mac on your LAN.

The model runs fully on-device through Apple's
[**FoundationModels**](https://developer.apple.com/documentation/foundationmodels) framework:
no network calls leave your Mac (unless you turn on web search), and there are no usage limits.

The model's context window depends on your Mac's hardware. Run `apfel --model-info` to see the
window on your Mac:

| macOS | Mac                                   | Context window |
|-------|---------------------------------------|----------------|
| 27    | M3 or newer with 12 GB or more memory | 8192 tokens    |
| 27    | Any other Apple Silicon Mac           | 4096 tokens    |
| 26    | Any Apple Silicon Mac                 | 4096 tokens    |

## Set up

How to set up the Mac and HA depends on your hardware and OS. The following page allows you to put in
your setup and receive the proper configuration.

[![Configure your setup](https://img.shields.io/badge/Configure_your_setup-0071e3?style=for-the-badge)](https://fi-153.github.io/apfel-home-assistant/)

You can configure the server to work in one of these four modes:

| Mode                    | What the assistant does                     | macOS       |
|-------------------------|---------------------------------------------|-------------|
| Chat only               | Answers questions                           | 26 or later |
| Chat + search           | Answers questions and searches the web      | 26 or later |
| Chat + control          | Answers questions and controls your devices | 27          |
| Chat + control + search | Controls your devices and searches the web  | 27          |

Web search is optional and off by default. It uses
[apfel-mcp](https://github.com/Arthur-Ficial/apfel-mcp) (DuckDuckGo), which
`apfel-home-assistant web-search on` installs. Some sites block web search.

> [!NOTE]
> When web search is on, search queries leave your Mac.

## Configuration

Config lives at `$(brew --prefix)/etc/apfel-home-assistant.conf`. You rarely need to edit it.
The CLI wraps the common operations:

```bash
apfel-home-assistant show-config     # reprint the Home Assistant integration block
apfel-home-assistant rotate-token    # mint a fresh API key
apfel-home-assistant setup --force   # re-run setup, overwriting port + token
apfel-home-assistant web-search on   # turn web search on (installs apfel-mcp if needed)
apfel-home-assistant web-search off  # turn web search off
```

`web-search on` and `web-search off` restart the service for you.

After any manual edit:

```bash
brew services restart apfel-home-assistant
```

Logs live at `$(brew --prefix)/var/log/apfel-home-assistant.log`.

> [!IMPORTANT]
> For the server to start on boot without user intervention you need to enable
> [automatic login](https://support.apple.com/en-us/102316) from the Mac's settings.

## Uninstall

```bash
brew services stop apfel-home-assistant
brew uninstall apfel-home-assistant
rm "$(brew --prefix)/etc/apfel-home-assistant.conf"   # removes the config incl. the API token
brew uninstall apfel-mcp                               # only if you turned on web search
```

## Built with AI

This software was developed with strong assistance from Claude (Opus and other Anthropic
models), with humans leading the ideas, testing, and debugging. I say this openly because
it shaped how the project was built. If you are not happy with AI-developed code, this
software is not for you.
