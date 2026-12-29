#!/usr/bin/env python3
"""Витрина Crownville (HUB-2912): собрать index.html из index.template.html + public/apps.json.
Карточки вшиваются статически (видны без JS). Разметка ДОЛЖНА совпадать с src/lobby.ts (cardHtml/appsSig).
Запуск из client/:  python3 make_index.py"""
import json, html, gzip
def esc(x): return html.escape(str(x), quote=True)
A = json.load(open('public/apps.json', encoding='utf-8'))
apps = [x for x in A['apps'] if not x.get('hidden')]
apps.sort(key=lambda a: a.get('order', 0))

def pic(a, big):
    s = a.get('cover') or (a.get('shots') or [None])[0]
    lz = ' fetchpriority="high"' if big else ' loading="lazy"'
    if not s: return f'<img src="{esc(a["icon"])}" alt=""{lz} decoding="async" />'
    return (f'<img src="{esc(s)}-480.webp" srcset="{esc(s)}-480.webp 480w, {esc(s)}-800.webp 800w" '
            f'sizes="{"(max-width: 759px) 100vw, 620px" if big else "(max-width: 759px) 50vw, 300px"}" width="480" height="270" alt=""{lz} decoding="async" />')

def card_html(a, big):
    return (f'<button type="button" class="c{" big" if big else ""}" data-game="{esc(a["id"])}" data-card aria-haspopup="dialog"><span class="p">{pic(a, big)}<span class="ttl" aria-hidden="true">{esc(a["name"])}</span>'
            + ('<span class="t">Новое</span>' if a.get('isNew') else '')
            + f'</span><span class="n">{esc(a["name"])}</span><span class="d">{esc(a.get("desc", ""))}</span></button>')

def sig(lst):  # та же строка, что appsSig() в lobby.ts
    return '|'.join(f'{a["id"]}:{a["name"]}:{a.get("desc", "")}:{a.get("cover") or (a.get("shots") or [""])[0]}:{1 if a.get("isNew") else 0}' for a in lst)

t = open('index.template.html', encoding='utf-8').read()
mark = '<div class="grid" id="games-grid"><!--APPS-->'
assert mark in t
t = t.replace(mark, f'<div class="grid" id="games-grid" data-sig="{esc(sig(apps))}">' + ''.join(card_html(a, i == 0) for i, a in enumerate(apps)))
open('index.html', 'w', encoding='utf-8').write(t)
b = t.encode(); print('index.html', len(b), 'gzip', len(gzip.compress(b, 9)))
