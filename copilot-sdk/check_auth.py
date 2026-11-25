"""Check the sample's SDK identity without sending a model request."""

import asyncio

from copilot import CopilotClient


async def check() -> None:
    async with CopilotClient() as client:
        auth = await client.get_auth_status()
        if not auth.isAuthenticated:
            raise RuntimeError(
                "SDK is not authenticated. See launcher/docs/setup.md#authentication."
            )
        if not auth.login:
            raise RuntimeError(
                "SDK did not report a user login. Check token overrides and stored "
                "credentials; see launcher/docs/setup.md#authentication."
            )
        print(f"SDK authenticated as: {auth.login} (method: {auth.authType})")


async def main() -> None:
    await asyncio.wait_for(check(), timeout=60)


if __name__ == "__main__":
    asyncio.run(main())
