"""Reproducible Vercel frontend build; all output is public static content."""
from pathlib import Path
import shutil
import subprocess

ROOT = Path(__file__).resolve().parent


def main():
    pnpm = shutil.which("pnpm")
    if pnpm and subprocess.check_output([pnpm, "--version"], text=True).strip() == "11.25.0":
        command = [pnpm]
    else:
        npx = shutil.which("npx")
        if not npx:
            raise RuntimeError("Node.js with npx or pnpm 11.25.0 is required.")
        command = [npx, "--yes", "pnpm@11.25.0"]
    subprocess.run([*command, "--dir", "web", "install", "--frozen-lockfile"], cwd=ROOT, check=True)
    subprocess.run([*command, "--dir", "web", "build"], cwd=ROOT, check=True)
    output = ROOT / "public"
    if output.exists():
        shutil.rmtree(output)
    shutil.copytree(ROOT / "web" / "dist", output)
    if not (output / "index.html").is_file():
        raise RuntimeError("Frontend build is missing index.html.")
    print("Frontend copied to public/ for the Vercel CDN.")


if __name__ == "__main__":
    main()
