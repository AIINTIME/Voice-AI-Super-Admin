"""A short, readable device name from a browser string. "Chrome on Windows", "Safari on iPhone". Unknown input gives "Unknown device"."""

# Order matters: Edge and Opera also say Chrome, and Chrome also says Safari.
_BROWSERS = (("Edg/", "Edge"), ("EdgA/", "Edge"), ("OPR/", "Opera"), ("Firefox/", "Firefox"), ("FxiOS/", "Firefox"), ("CriOS/", "Chrome"),
             ("Chrome/", "Chrome"), ("Safari/", "Safari"))
_SYSTEMS = (("iPhone", "iPhone"), ("iPad", "iPad"), ("Android", "Android"), ("Windows", "Windows"), ("Mac OS X", "Mac"),
            ("Macintosh", "Mac"), ("CrOS", "ChromeOS"), ("Linux", "Linux"))


def device_name(user_agent: str | None) -> str:
    if not user_agent:
        return "Unknown device"
    browser = next((name for mark, name in _BROWSERS if mark in user_agent), None)
    system = next((name for mark, name in _SYSTEMS if mark in user_agent), None)
    if browser and system:
        return f"{browser} on {system}"
    if browser or system:
        return browser or system  # type: ignore[return-value]
    # Not a known browser (a script, a tool): name it by its product, for example "curl" or "Python-urllib".
    product = user_agent.strip().split("/")[0].split(" ")[0][:30]
    return product or "Unknown device"


def is_phone_or_tablet(device: str) -> bool:
    return device.endswith(("iPhone", "iPad", "Android"))
