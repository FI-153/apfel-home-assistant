# apfel-home-assistant

On-device LLM for Home Assistant, powered by Apple Intelligence's foundation model.
Every token stays on your Mac: no cloud, no API key to pay for, no model downloads, full privacy.

Homebrew wrapper around [apfel](https://github.com/Arthur-Ficial/apfel), pre-configured as a
conversation backend for [Home Assistant](https://www.home-assistant.io/) via the
**Extended OpenAI Conversation** integration.

<img width="1326" height="949" alt="Screen Shot 2026-04-21 at 10 00 19 PM" src="https://github.com/user-attachments/assets/83fd5236-dbbe-4473-b14f-e44b63e336bc" />

## Requirements

- macOS 26 (Tahoe) or later on Apple Silicon (M1+). macOS 27 is recommended as it ships Apple's
  newer on-device model (AFM 3).
- Apple Intelligence enabled in **System Settings → Apple Intelligence & Siri**.
- [Home Assistant](https://www.home-assistant.io) able to reach this Mac on your LAN.

The model runs fully on-device through Apple's
[**FoundationModels**](https://developer.apple.com/documentation/foundationmodels) framework —
no network calls leave your Mac, and there are no usage limits.

The model's context window (prompt and answer together) depends on your Mac:

| macOS | Mac                                   | Context window |
|-------|---------------------------------------|----------------|
| 27    | M3 or newer with 12 GB or more memory | 8192 tokens    |
| 27    | Any other Apple Silicon Mac           | 4096 tokens    |
| 26    | Any Apple Silicon Mac                 | 4096 tokens    |

Run `apfel --model-info` to see the window on your Mac.

> [!NOTE]
> You can also use your Mac's on-device speech-to-text model as the STT stage of a Home Assistant voice pipeline.
> See [wyoming-apple-stt](https://github.com/FI-153/wyoming-apple-stt) to integrate it.

## Examples
|   |   |   |
|:-:|:-:|:-:|
| <img width="300" alt="example1" src="https://github.com/user-attachments/assets/6ed35be2-ae14-4436-a214-38f3ff097514" /> | <img width="300" alt="example2" src="https://github.com/user-attachments/assets/11d4ae41-528d-451f-a95e-3170ab57ed8d" /> | <img width="300" alt="example3" src="https://github.com/user-attachments/assets/c037124e-b53a-48df-b9d5-a00db50cac06" /> |
| <img width="300" alt="example4" src="https://github.com/user-attachments/assets/c3b77e4b-31fd-4371-ad0e-6a174efd1b31" /> | <img width="300" alt="example5" src="https://github.com/user-attachments/assets/a619d47a-1c3f-4ee7-bff6-9129512badbb" /> | <img width="300" alt="example5" src="https://github.com/user-attachments/assets/f17de49f-7018-4e3f-b111-d5531682ee1c" /> |

## Install (Homebrew)

```bash
brew tap FI-153/tap
brew install apfel-home-assistant
apfel-home-assistant setup
brew services start apfel-home-assistant
```

> [!NOTE]
> `setup` picks a free port, mints an API token, and prints the **Base URL**, **API Key**,
> and **Model ID** to paste into Home Assistant. The server starts at login.

## Connect to Home Assistant

1. **Add the integration.** In Home Assistant, open **Settings → Devices & services →
   Add integration → Extended OpenAI Conversation** and paste the values from `setup`:

   - **Base URL** — `http://<your-mac-lan-ip>:<port>/v1`
   - **API Key** — the token minted by `setup`

2. **Point it at the local model.** On the integration card, click the gear icon and:

   - Set **chat_model** to `apple-foundationmodel`.
   - Set the **Context Threshold** to match your Mac's context window (see
     [Requirements](#requirements)): `4000` for a 4096-token window, `8000` for an 8192-token
     window.

3. **Choose a mode**, apply its settings in the same dialog, then click **Submit**:

   - [Device control](#device-control-macos-27) (macOS 27 only): the assistant answers questions
     and controls your devices, for example "turn off the kitchen light".
   - [Chat only](#chat-only): the assistant answers questions but cannot control devices.

### Device control (macOS 27)

On macOS 27 the model can call Home Assistant services through the integration's tools.

- Enable **Use Tools**.
- In the **Prompt Template**, delete these two lines from the default template:

  ```jinja
  Do not execute service without user's confirmation.
  Do not restate or appreciate what user says, rather make a quick inquiry.
  ```

  Then replace the **Functions** field with:

  ```yaml
  - spec:
      name: execute_services
      description: Use this function to execute service of devices in Home Assistant.
      parameters:
        type: object
        properties:
          list:
            type: array
            items:
              type: object
              properties:
                domain:
                  type: string
                  description: The domain of the service
                service:
                  type: string
                  description: The Home Assistant service to call, e.g. turn_on, turn_off, open_cover, close_cover, set_temperature
                service_data:
                  type: object
                  description: The service data object to indicate what to control.
                  additionalProperties: true
                  properties:
                    entity_id:
                      type: string
                      description: The entity_id retrieved from available devices. It must start with domain, followed by dot character.
                    brightness_pct:
                      type: integer
                      description: Light brightness 0-100
                    temperature:
                      type: number
                      description: Target temperature for climate entities
                  required:
                  - entity_id
              required:
              - domain
              - service
              - service_data
    function:
      type: native
      name: execute_service
  ```

  Compared with the integration's default, this spec lists example service names and lets the
  model send values such as brightness and temperature.

### Chat only

- In the **Prompt Template**, delete these two lines from the default template:

  ```jinja
  Do not execute service without user's confirmation.
  Do not restate or appreciate what user says, rather make a quick inquiry.
  ```

  then append

  ```jinja
  You will also be asked general knowledge questions which you will answer kindly and concisely.
  Do not restate or appreciate what user says, rather make a quick inquiry.
  Keep your answers below 100 tokens.
  ```
- Clear the default **Functions** field and enter `[]`.
- Disable **Use Tools**.

> [!IMPORTANT]
> The Mac and Home Assistant must be on the same LAN, or Home Assistant must otherwise
> be able to reach the Mac's IP on the chosen port.

## Configuration

Config lives at `$(brew --prefix)/etc/apfel-home-assistant.conf`. You rarely need to edit it —
the CLI wraps the common operations:

```bash
apfel-home-assistant show-config     # reprint the Home Assistant integration block
apfel-home-assistant rotate-token    # mint a fresh API key
apfel-home-assistant setup --force   # re-run setup, overwriting port + token
```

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
```

## Built with AI

This software was developed with strong assistance from Claude (Opus and other Anthropic
models), with humans leading the ideas, testing, and debugging. I say this openly because
it shaped how the project was built. If you are not happy with AI-developed code, this 
software is not for you.
