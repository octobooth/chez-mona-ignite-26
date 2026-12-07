# Chez Mona canvas

The native `octobooth-diner` canvas runs the [original launcher](../../../launcher/docs/how-it-works.md): its four recipes, menu, intro, lab steps, quiz and hints, cleanup checklist, receipt, and **Next guest** flow. It serves the original HTML, CSS, fonts, images, and [lab content](../../../launcher/content/labs.json) directly.

## Open

Open the **Octobooth diner** canvas in Copilot. It lands on **Choose a lab**. Reset and **Next guest** return to that chooser.

The launcher needs an existing Python 3.12+ environment with the dependencies in [`launcher/pyproject.toml`](../../../launcher/pyproject.toml). The extension uses the `python` open input, then `CHEZ_MONA_PYTHON`, then `launcher/.venv`, then Python on PATH. It does not install dependencies. Follow the [original laptop setup](../../../launcher/docs/setup.md) for a configured booth machine.

Optional open inputs are `station` (a short station name), `python` (an existing interpreter), and `role` (`station`, the default, or `fridge`). Local guest folders and counts are isolated under the Copilot data directory for this conversation and station. The original SDK starter and editor actions, local cleanup, printer handling, and completion counts run in the original Python backend.

## Optional scanning

QR scanning is off by default. Ask Copilot to enable or disable it with the canvas's `set_qr_experience` action. The choice is saved for this conversation's station. Enabling it reveals the original **Scan a ticket instead** control; it does not request the camera until that control is selected. Scanning opens the same lab as direct selection. Disabling it stops scanning and returns a scanning page to the menu without interrupting an open lab.

The ordinary website retains its scan-first default. Fridge ticket printing and receipt printing are independent of the canvas's scanning setting.

## Original prerequisites

The Fried Chicken lab uses the original **Open in VS Code** action and requires VS Code. Optional sample execution still requires the SDK sample's dependencies and authentication; opening the canvas does not run it. Linked GitHub examples may require access or sign-in. USB receipt/ticket printing requires the supported booth hardware; printer errors remain visible, and **Next guest** still works. See the [booth guide](../../../launcher/docs/run-booth.md).

## Packaging

Keep the extension files together. A packaged copy includes `launcher/` and `copilot-sdk/` beside `extension.mjs`, preserving their relative layout and bundled licenses. A repository checkout uses those directories at the repository root. Do not bundle a virtual environment, guest folders, or station data.

The Soup reading example is an unchanged copy of the public [Tailspin Toys workflow](https://github.com/github-samples/tailspin-toys/blob/5cea2126c68a80d29f771ef14eb9e8cac0c91f65/.github/workflows/weekly-workshop-triage.md), distributed under its [MIT license](../../../launcher/content/examples/LICENSE). It lives in `launcher/content/examples/`, not `.github/workflows`, and is not executed by the diner.

## Checks

With an existing launcher Python environment selected:

```sh
node --test launcher/tests/test_app.cjs .github/extensions/octobooth-diner/tests/runtime.test.mjs
cd launcher
python -B -m unittest discover -s tests
```

Set `CHEZ_MONA_PYTHON` for the Node integration test when the environment is not `launcher/.venv` or Python on PATH. Tests use isolated local data; printer tests replace USB submission with a test double.
