# Set up on macOS

Use macOS for a local launcher preview and the Fried Chicken SDK sample. The original launcher is **not a complete Mac booth station or fridge**: its [USB printer implementation](../chez_mona/printer.py) requires Windows, and [automatic VS Code window detection/closing](../chez_mona/sdk_session.py) is Windows-only. A Mac cannot print guest tickets or receipts through this launcher. Use [Windows setup](setup.md) for the full booth flow.

These commands are manual setup instructions, not a macOS installer. Run them in Terminal as the same macOS user who will run the launcher. They download software/packages; review them and obtain any device-owner approval first. Keep existing package feeds, proxy/certificate configuration and authentication. If a download is blocked, use your organization's approved route rather than replacing settings.

## Install the tools

1. If Homebrew is missing, follow the [Homebrew installation instructions](https://brew.sh), including its Command Line Tools and shell setup prompts. Reuse an existing installation.
2. Install only the tools you are missing; check with `git --version`, `gh --version`, `uv --version`, and `code --version` first:

   ```bash
   brew install git gh uv
   brew install --cask visual-studio-code microsoft-edge
   ```

   Omit already-installed packages from those commands. If VS Code is installed but `code` is missing, open its Command Palette and run **Shell Command: Install 'code' command in PATH**, then reopen Terminal. See [VS Code on macOS](https://code.visualstudio.com/docs/setup/mac#_launching-from-the-command-line).

3. **Person:** Install the booth-approved GitHub Copilot app. Its sign-in is separate from GitHub CLI, VS Code and the browser. Keep the app in the Dock if useful.

## Authenticate and prepare the repo

1. Follow the same [authentication requirements](setup.md#authentication) as Windows, including separate browser/editor/app sign-ins and checking for unintended token overrides. Check the CLI account and repo access:

   ```bash
   gh auth status --active --hostname github.com
   gh api repos/octobooth/chez-mona-ignite-26 --jq .full_name
   ```

   If sign-in is needed, run `gh auth login --web --git-protocol https --hostname github.com`. Check the browser account before approving OAuth, SSO or two-factor authentication. To select a saved account, run `gh auth switch --hostname github.com --user BOOTH_ACCOUNT`, replacing `BOOTH_ACCOUNT` with its login. Rerun the access check; resolve a 403/404 before cloning.

2. For a new checkout, this one-liner configures GitHub CLI's Git credential helper and clones the private repo to the Desktop. It stops if cloning fails and does not overwrite an existing folder:

   ```bash
   gh auth setup-git --hostname github.com && git clone https://github.com/octobooth/chez-mona-ignite-26.git "$HOME/Desktop/chez-mona-ignite-26" && cd "$HOME/Desktop/chez-mona-ignite-26"
   ```

   For an existing checkout, `cd` to its root instead. Review local changes before updating it; do not reclone over it.

3. From the repo root, install the extension, dependencies and pinned runtime, then check the SDK identity:

   ```bash
   code --install-extension GitHub.copilot-chat &&
   uv sync --locked --project launcher &&
   uv sync --project copilot-sdk &&
   uv run --project copilot-sdk python -m copilot download-runtime &&
   uv run --project copilot-sdk python copilot-sdk/check_auth.py
   ```

   uv manages the required Python version. Stop if any command fails. The download must report `Runtime cached at`, and the auth check must report the intended booth login. Compare it with `gh api user --jq .login`; stored Copilot CLI credentials can take precedence over the CLI account. An authenticated result is not proof of model entitlement.

4. **Person:** Complete browser, VS Code Copilot Chat and Copilot app sign-ins. From the repo root, run the sample to verify a real model request (this may consume Copilot usage):

   ```bash
   (cd copilot-sdk && uv run main.py)
   ```

   Expect a menu tool call and a vegetarian recommendation. Resolve authentication, entitlement or network failures before using the SDK sample.

## Preview the launcher

Do not run [`start.ps1`](../start.ps1) on macOS: it starts Windows processes and looks for Edge in Windows installation paths. From the repo root, start the server directly:

```bash
cd launcher
uv run python -u -m chez_mona --role station
```

Open [the cooking station](http://localhost:8765) in Edge. For a fridge preview, use `--role fridge` and open [the fridge](http://localhost:8766). To preview both at once, run the second server in another terminal. Keep the terminals open and press **Control+C** to stop each server.

**Person:** Allow camera access in the browser and, if prompted, in **System Settings > Privacy & Security > Camera**. Use **Manually select a lab instead** when no ticket is available. For the staff panel, use **Control+Shift+M** (Control, not Command) or hold the Chez Mona logo.

The staff panel reports **Printing needs Windows** on a Mac. Printer checks, **Print my ticket** and **Check, please!** cannot succeed; there is no print simulation or supported CUPS configuration. Do not use successful page loading as proof that the full booth flow works.

Fried Chicken can open VS Code when `code` is on PATH, but the launcher cannot detect or close its Mac windows. Close the guest's VS Code window yourself **before** returning to Scan, starting another guest, or stopping the server; the guest folder may be deleted during cleanup. These instructions do not add macOS printing or window-management support.
