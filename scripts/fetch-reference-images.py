"""Refresh public reference images. See public/images/CREDITS.md for sources."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1] / "public" / "images"
ROOT.mkdir(parents=True, exist_ok=True)
BOOKS = {
    "48-laws": "9780140280197", "human-nature": "9780525428145",
    "mastery": "9780670024964", "psychology-money": "9780857197689",
    "babylon": "9780451205360", "intelligent-investor": "9780060555665",
    "atomic-habits": "9780735211292", "deep-work": "9781455586691",
    "thinking": "9780374533557", "meditations": "9780812968255",
    "alexander": "9781416592808", "meaning": "9780807014271",
}
ASSETS = {
    "tesla.jpg": "https://upload.wikimedia.org/wikipedia/commons/7/79/Tesla_circa_1890.jpeg",
    "audi-r8.jpg": "https://upload.wikimedia.org/wikipedia/commons/3/30/Audi_R8_V10_4S_FL_Matte_Black_%284%29.jpg",
    **{f"book-{name}.jpg": f"https://covers.openlibrary.org/b/isbn/{isbn}-M.jpg?default=false"
       for name, isbn in BOOKS.items()},
}
def fetch(pair):
    name, url = pair
    if (ROOT / name).exists():
        return None
    try:
        # Use the system's curl certificate store.
        data = subprocess.run(
            ["curl", "--fail", "--location", "--silent", "--show-error", "--retry", "3", "--max-time", "40", url],
            check=True, capture_output=True,
        ).stdout
        if not data.startswith(b"\xff\xd8"):
            raise ValueError("Response is not a JPEG")
        (ROOT / name).write_bytes(data)
        print(name, len(data), flush=True)
    except Exception as error:
        print(name, "FAILED", error, flush=True)
        return name
with ThreadPoolExecutor(max_workers=4) as pool:
    failures = [name for name in pool.map(fetch, ASSETS.items()) if name]
if failures:
    raise SystemExit("Missing images: " + ", ".join(failures))
