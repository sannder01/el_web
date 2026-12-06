#!/usr/bin/env python3
"""Volt — product photos from the makers' and shops' own product pages.

    python3 -I tools/fetch_photos.py <pages.txt> <out dir: img/p> <work dir> [id1,id2] [pick=id:n,...]

pages.txt holds "<product id> <product page url>" lines (several pages per id are tried in order).
For every page it reads the gallery images the page links (og:image, JSON-LD, <img>, srcset),
downloads them, keeps the large ones shot on a clean white or transparent background,
crops each to the product, centres it on a white 4:3 canvas and saves <out>/<id>.jpg.
The four best candidates per product land in <work>/<id>/0..3.jpg for a visual check;
pick=id:n swaps in candidate n. sources.json records where every photo came from.
Photos belong to their makers and shops.
"""
import html, io, json, os, re, sys, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps

UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
PAGES, OUT, WORK = sys.argv[1], sys.argv[2], sys.argv[3]
ARGS = sys.argv[4:]
ONLY = next((set(a.split(',')) for a in ARGS if '=' not in a), None)
PICK = dict(p.split(':') for a in ARGS if a.startswith('pick=') for p in a[5:].split(','))
SKIP = re.compile(r'logo|icon|sprite|flag|badge|award|favicon|avatar|banner|payment|social|placeholder|loading|\.svg|\.gif', re.I)


def get(url, timeout=20, limit=15_000_000, referer=None):
    h = {'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.8', 'Accept': '*/*'}
    if referer:
        h['Referer'] = referer
    with urllib.request.urlopen(urllib.request.Request(url, headers=h), timeout=timeout) as r:
        data = r.read(limit + 1)
    if len(data) > limit:
        raise ValueError('too big')
    return data


def variants(u):
    """Bigger renditions for CDNs that put the size in the URL."""
    out = [u]
    if 'neweggimages.com' in u:
        m = re.search(r'/(?:productimage|ProductImage)(?:Compress[^/]*)?/(?:nb\d+/)?([^/?]+\.(?:jpg|png))', u, re.I)
        if m:
            out = [f'https://c1.neweggimages.com/productimage/nb1280/{m.group(1)}',
                   f'https://c1.neweggimages.com/ProductImage/{m.group(1)}', u]
    elif 'assets.corsair.com/image/upload' in u:
        out = [re.sub(r'w_\d+', 'w_1400', u), u]
    elif 'dlcdnwebimgs.asus.com/gain/' in u:
        base = re.match(r'(https://dlcdnwebimgs\.asus\.com/gain/[0-9a-fA-F-]+/)', u)
        if base:
            out = [base.group(1) + 'w1000', base.group(1)]
    return out


def candidates(page_url, page):
    seen, out = set(), []

    def add(u, prio):
        u = html.unescape(u.strip()).replace('\\/', '/')
        if u.startswith('//'):
            u = 'https:' + u
        u = urllib.parse.urljoin(page_url, u)
        if not u.startswith('http') or SKIP.search(u.split('?')[0]):
            return
        for v in variants(u):
            if v not in seen:
                seen.add(v); out.append((prio, len(out), v))

    for m in re.finditer(r'<meta[^>]+(?:property|name)=["\'](?:og:image|twitter:image)(?::src)?["\'][^>]*>', page, re.I):
        c = re.search(r'content=["\']([^"\']+)', m.group(0))
        if c:
            add(c.group(1), 0)
    for m in re.finditer(r'"image"\s*:\s*(\[[^\]]*\]|"[^"]+")', page):
        for u in re.findall(r'"(https?:[^"]+)"', m.group(1)):
            add(u, 1)
    for m in re.finditer(r'<img\b[^>]*>', page, re.I):
        tag = m.group(0)
        for attr in ('data-zoom-image', 'data-large', 'data-src', 'data-lazy-src', 'data-original', 'src'):
            a = re.search(attr + r'=["\']([^"\']+)', tag, re.I)
            if a and not a.group(1).startswith('data:'):
                add(a.group(1), 2); break
        s = re.search(r'srcset=["\']([^"\']+)', tag, re.I)
        if s:
            parts = [p.strip().split(' ')[0] for p in s.group(1).split(',') if p.strip()]
            if parts:
                add(parts[-1], 2)
    for u in re.findall(r'https?:(?:\\?/){2}[^"\'\s<>()]+?\.(?:jpe?g|png|webp)(?:\?[^"\'\s<>()]*)?', page, re.I):
        add(u, 3)
    out.sort()
    return [u for _, _, u in out][:45]


def on_white(im):
    if im.mode in ('RGBA', 'LA', 'P') or 'transparency' in im.info:
        im = im.convert('RGBA'); bg = Image.new('RGBA', im.size, (255, 255, 255, 255))
        bg.alpha_composite(im); im = bg
    return im.convert('RGB')


def border_white(im):
    w, h = im.size; px = im.load(); pts = []
    step = max(1, min(w, h) // 150)
    for x in range(0, w, step):
        pts += [px[x, 1], px[x, h - 2]]
    for y in range(0, h, step):
        pts += [px[1, y], px[w - 2, y]]
    return sum(1 for p in pts if min(p) > 238) / len(pts)


def bbox(im):
    m = ImageOps.invert(im.convert('L')).point(lambda v: 255 if v > 14 else 0)
    return m.getbbox()


def evaluate(args):
    url, referer = args
    try:
        im = Image.open(io.BytesIO(get(url, referer=referer)))
        im.load(); im = on_white(im)
    except Exception:
        return None
    w, h = im.size
    if min(w, h) < 360 or max(w, h) / min(w, h) > 2.6:
        return None
    bb = bbox(im)
    if not bb:
        return None
    bw = border_white(im)
    fill = (bb[2] - bb[0]) * (bb[3] - bb[1]) / (w * h)
    if bw < 0.92 or fill < 0.06:
        return None
    return dict(url=url, im=im, w=w, h=h, bw=bw, fill=fill,
                score=bw * 100 + min(min(w, h), 1200) / 40 + min(fill, 0.5) * 20)


def compose(im, W=1200, H=900, pad=0.84):
    crop = im.crop(bbox(im))
    s = min(W * pad / crop.width, H * pad / crop.height, 2.0)
    crop = crop.resize((max(1, round(crop.width * s)), max(1, round(crop.height * s))), Image.LANCZOS)
    canvas = Image.new('RGB', (W, H), (255, 255, 255))
    canvas.paste(crop, ((W - crop.width) // 2, (H - crop.height) // 2))
    return canvas


def main():
    os.makedirs(OUT, exist_ok=True); os.makedirs(WORK, exist_ok=True)
    src_path = os.path.join(OUT, 'sources.json')
    sources = json.load(open(src_path)) if os.path.exists(src_path) else {}
    pages = {}
    for line in open(PAGES):
        if line.strip() and not line.startswith('#'):
            pid, url = line.split(None, 1)
            pages.setdefault(pid, []).append(url.strip())
    for pid, urls in pages.items():
        if ONLY and pid not in ONLY:
            continue
        cands, tried = [], 0
        for page_url in urls:
            try:
                page = get(page_url).decode('utf-8', 'ignore')
            except Exception as e:
                print(f'PAGE FAIL {pid} {page_url} {e}', flush=True); continue
            imgs = candidates(page_url, page); tried += len(imgs)
            with ThreadPoolExecutor(6) as ex:
                cands += [c for c in ex.map(evaluate, [(u, page_url) for u in imgs]) if c]
            if len(cands) >= 3:
                break
        if not cands:
            print(f'NO PHOTO {pid} (tried {tried})', flush=True); continue
        uniq = {}
        for c in sorted(cands, key=lambda c: -c['score']):
            key = (c['w'], c['h'], round(c['fill'], 3))
            uniq.setdefault(key, c)
        cands = list(uniq.values())
        d = os.path.join(WORK, pid); os.makedirs(d, exist_ok=True)
        for i, c in enumerate(cands[:4]):
            compose(c['im'], 400, 300).save(os.path.join(d, f'{i}.jpg'), quality=82)
        best = cands[min(int(PICK.get(pid, 0)), len(cands) - 1)]
        compose(best['im']).save(os.path.join(OUT, pid + '.jpg'), quality=86, optimize=True, progressive=True)
        sources[pid] = best['url']
        print(f"OK {pid} {best['w']}x{best['h']} white={best['bw']:.2f} n={len(cands)} {urllib.parse.urlparse(best['url']).netloc}", flush=True)
    json.dump(sources, open(src_path, 'w'), ensure_ascii=False, indent=1)


main()
