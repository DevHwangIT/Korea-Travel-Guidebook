# -*- coding: utf-8 -*-
"""Normalize public HTML pages (idempotent — safe to run any time).

What it does to every page under pages/ and the home page:
  1. Static SEO tags when missing: canonical, meta description, Open Graph,
     Twitter card (redirect stubs are skipped). Description comes from the
     page's own Korean intro text; image from the page's first photo.
  2. Removes the old hard-coded KR/EN/JP buttons inside <nav class="lang-switch">
     (js/i18n.js renders the full 8-language switcher there anyway).
  3. Adds loading="lazy" decoding="async" to every <img> except the first one
     in <main> (the hero), so long lists don't download every photo up front.
  4. Points heavy PNG art at the lighter JPEG copies (menu tiles, footer).

Runs automatically from tool/update-version.py. Manual:
  python tool/normalize-html.py            # write changes
  python tool/normalize-html.py --dry-run  # only report
"""
from __future__ import annotations

import html
import re
import sys
from pathlib import Path

TOOL_DIR = Path(__file__).resolve().parent
ROOT = TOOL_DIR.parent

SKIP_PARTS = {"tool", ".git", "node_modules", "__pycache__", ".cache", "templates", "components"}
DEFAULT_OG_IMAGE = "Images/cover/korea-cover.png"
SITE_NAME = "Korea Travel Guide"

# PNG → JPEG copies (same picture, ~85% smaller). PNGs with transparency stay PNG.
IMAGE_SWAPS = {
    "Images/cover/footer-korea.png": "Images/cover/footer-korea.jpg",
    "Images/menu/convenience-store.png": "Images/menu/convenience-store.jpg",
    "Images/menu/desserts.png": "Images/menu/desserts.jpg",
    "Images/menu/festivals.png": "Images/menu/festivals.jpg",
    "Images/menu/foods.png": "Images/menu/foods.jpg",
    "Images/menu/travel-courses.png": "Images/menu/travel-courses.jpg",
}

DESC_KEY_RE = re.compile(r"\.(about|desc|description|lead|intro|summary|tagline|subtitle|sub)$", re.I)
REDIRECT_RE = re.compile(r"http-equiv=[\"']refresh[\"']|location\.replace\(", re.I)
LEGACY_LANG_RE = re.compile(
    r'(<nav class="lang-switch"[^>]*>)\s*(?:<button type="button" data-set-lang="[^"]*">[^<]*</button>\s*)+(</nav>)'
)
IMG_RE = re.compile(r"<img\b[^>]*>", re.I)
SCRIPT_RE = re.compile(r"<script\b.*?</script>", re.I | re.S)


def site_origin() -> str:
    cfg = (ROOT / "js" / "site-config.js").read_text(encoding="utf-8")
    m = re.search(r'SITE_ORIGIN:\s*"([^"]+)"', cfg)
    return (m.group(1) if m else "https://korea-guidebook.cloud").rstrip("/")


def strip_tags(s: str) -> str:
    s = re.sub(r"<[^>]+>", " ", s)
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def clip(s: str, n: int = 155) -> str:
    if len(s) <= n:
        return s
    cut = s[: n - 1].rstrip()
    return cut + "…"


def page_url(origin: str, rel: str) -> str:
    rel = rel.replace("\\", "/")
    if rel == "index.html":
        return origin + "/"
    if rel.endswith("index.html"):
        rel = rel[: -len("index.html")]
    return origin + "/" + rel


def main_html(text: str) -> str:
    m = re.search(r"<main\b.*?</main>", text, re.I | re.S)
    if m:
        return m.group(0)
    m = re.search(r"<body\b.*?</body>", text, re.I | re.S)
    return m.group(0) if m else text


def find_description(text: str) -> str:
    body = SCRIPT_RE.sub("", main_html(text))
    for m in re.finditer(r'<(p|dd|div|span|h2)\b[^>]*data-i18n="([^"]+)"[^>]*>(.*?)</\1>', body, re.I | re.S):
        if DESC_KEY_RE.search(m.group(2)):
            t = strip_tags(m.group(3))
            if len(t) >= 12:
                return t
    for m in re.finditer(r"<p\b([^>]*)>(.*?)</p>", body, re.I | re.S):
        attrs = m.group(1)
        if re.search(r'class="[^"]*(back-link|tabs-help|footer)', attrs):
            continue
        t = strip_tags(m.group(2))
        if len(t) >= 20:
            return t
    return ""


def find_image(text: str, rel: str, origin: str) -> str:
    body = SCRIPT_RE.sub("", main_html(text))
    for m in IMG_RE.finditer(body):
        src = re.search(r'\ssrc="([^"]+)"', m.group(0))
        if not src:
            continue
        s = src.group(1).split("?")[0]
        if s.startswith(("data:", "about:", "http:", "https:")) or not s:
            continue
        base = (ROOT / rel).parent
        try:
            target = (base / s).resolve().relative_to(ROOT.resolve())
        except ValueError:
            continue
        if (ROOT / target).is_file():
            return origin + "/" + target.as_posix()
    return origin + "/" + DEFAULT_OG_IMAGE


def add_seo(text: str, rel: str, origin: str) -> str:
    esc = lambda v: html.escape(v, quote=True)  # noqa: E731
    head_end = text.find("</head>")
    if head_end < 0 or REDIRECT_RE.search(text[:head_end]):
        return text
    head = text[:head_end]
    title_m = re.search(r"<title>(.*?)</title>", head, re.I | re.S)
    if not title_m:
        return text
    title = strip_tags(title_m.group(1)) or SITE_NAME
    url = page_url(origin, rel)
    desc = clip(find_description(text))
    image = find_image(text, rel, origin)

    # Pages moved or renamed by the CMS keep their old absolute URLs: fix them.
    origin_re = re.escape(origin)
    def _fix(m):
        return m.group(1) + esc(url) + m.group(3)
    for pat in (
        r'(<link rel="canonical" href=")(' + origin_re + r'/[^"]*)(">)',
        r'(<meta property="og:url" content=")(' + origin_re + r'/[^"?#]*)(">)',
    ):
        head = re.sub(pat, lambda m: _fix(m) if m.group(2) != url else m.group(0), head)
    old_img = re.search(r'<meta property="og:image" content="(' + origin_re + r'/pages/[^"]*)">', head)
    if old_img and not (ROOT / old_img.group(1)[len(origin) + 1 :]).is_file():
        head = head.replace(old_img.group(0), f'<meta property="og:image" content="{esc(image)}">')
    # A page created before its photo existed got the site default; use the photo now.
    default_img = f'<meta property="og:image" content="{origin}/{DEFAULT_OG_IMAGE}">'
    if default_img in head and not image.endswith(DEFAULT_OG_IMAGE) and 'data-seo-image' not in text[:600]:
        head = head.replace(default_img, f'<meta property="og:image" content="{esc(image)}">')
    text = head + text[head_end:]
    head_end = len(head)

    tags = []
    if 'rel="canonical"' not in head:
        tags.append(f'<link rel="canonical" href="{esc(url)}">')
    if desc and 'name="description"' not in head:
        tags.append(f'<meta name="description" content="{esc(desc)}">')
    if 'property="og:title"' not in head:
        tags.append('<meta property="og:type" content="article">')
        tags.append(f'<meta property="og:site_name" content="{SITE_NAME}">')
        tags.append(f'<meta property="og:title" content="{esc(title)}">')
        if desc:
            tags.append(f'<meta property="og:description" content="{esc(desc)}">')
        tags.append(f'<meta property="og:url" content="{esc(url)}">')
        tags.append(f'<meta property="og:image" content="{esc(image)}">')
        tags.append('<meta property="og:locale" content="ko_KR">')
    if 'name="twitter:card"' not in head:
        tags.append('<meta name="twitter:card" content="summary_large_image">')
    if not tags:
        return text
    line_start = text.rfind("\n", 0, title_m.start()) + 1
    indent = re.match(r"[ \t]*", text[line_start:]).group(0)
    insert_at = title_m.end()
    block = "".join("\n" + indent + t for t in tags)
    return text[:insert_at] + block + text[insert_at:]


def add_lazy(text: str) -> str:
    start = text.find("<main")
    if start < 0:
        start = text.find("<body")
    if start < 0:
        return text
    # Keep <script> bodies untouched (they may contain <img> strings).
    protected = [(m.start(), m.end()) for m in SCRIPT_RE.finditer(text)]

    def in_script(pos: int) -> bool:
        return any(a <= pos < b for a, b in protected)

    # The hero is the first <img> inside <main> (or the first in <body> when the
    # page has no <main>); it stays eager. Everything else — cards, body photos,
    # footer art — is lazy.
    main_m = re.search(r"<main\b.*?</main>", text, re.I | re.S)
    hero_end = main_m.end() if main_m else len(text)
    hero_pos = None
    for m in IMG_RE.finditer(text, start):
        if m.start() < hero_end and not in_script(m.start()):
            hero_pos = m.start()
        break

    out = []
    last = 0
    for m in IMG_RE.finditer(text, start):
        if in_script(m.start()):
            continue
        tag = m.group(0)
        if m.start() == hero_pos:
            continue
        if re.search(r"\sloading=", tag, re.I):
            continue
        new = tag[:-1].rstrip()
        closer = "/>" if new.endswith("/") else ">"
        if new.endswith("/"):
            new = new[:-1].rstrip()
        new = new + ' loading="lazy" decoding="async"' + (" />" if closer == "/>" else ">")
        out.append(text[last : m.start()])
        out.append(new)
        last = m.end()
    out.append(text[last:])
    return "".join(out)


def swap_images(text: str) -> str:
    for old, new in IMAGE_SWAPS.items():
        text = text.replace(old, new)
    return text


def normalize(text: str, rel: str, origin: str) -> str:
    text = swap_images(text)
    text = LEGACY_LANG_RE.sub(r"\1\2", text)
    text = add_seo(text, rel, origin)
    text = add_lazy(text)
    return text


def iter_pages():
    yield ROOT / "index.html"
    for p in sorted((ROOT / "pages").rglob("*.html")):
        if SKIP_PARTS.intersection(p.relative_to(ROOT).parts):
            continue
        yield p


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    dry = "--dry-run" in argv
    origin = site_origin()
    changed = 0
    total = 0
    for path in iter_pages():
        total += 1
        raw = path.read_bytes().decode("utf-8")
        crlf = "\r\n" in raw
        text = raw.replace("\r\n", "\n") if crlf else raw
        rel = path.relative_to(ROOT).as_posix()
        new = normalize(text, rel, origin)
        if new != text:
            changed += 1
            if not dry:
                out = new.replace("\n", "\r\n") if crlf else new
                tmp = path.with_suffix(".html.tmp")
                tmp.write_bytes(out.encode("utf-8"))
                tmp.replace(path)
    print(f"normalize-html: {changed}/{total} pages {'would change' if dry else 'updated'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
