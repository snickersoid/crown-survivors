#!/usr/bin/env python3
"""Витрина Crownville Corp (entry5): собрать index.html из index.template.html + public/apps.json.
Карточки вшиваются статически (видны без JS). Разметка ДОЛЖНА совпадать с src/lobby.ts (featHtml/cardsHtml/appsSig).
Запуск из client/:  python3 make_index.py"""
import json, html, gzip
def esc(x): return html.escape(str(x), quote=True)
A = json.load(open('public/apps.json', encoding='utf-8'))
apps = [x for x in A['apps'] if not x.get('hidden')]
apps.sort(key=lambda a: a.get('order', 0))
feat = next((x for x in apps if x.get('featured')), None)
ARROW = '<svg aria-hidden="true"><use href="#i-arrow"/></svg>'

def pic(a, sizes, w, h, lazy=True):
    p = a.get('poster')
    if not p:
        return f'<img src="{esc(a["icon"])}" width="{w}" height="{h}" alt="" loading="lazy" decoding="async" />'
    lz = ' loading="lazy"' if lazy else ''
    return (f'<img src="{esc(p)}-640.webp" srcset="{esc(p)}-640.webp 640w, {esc(p)}-1280.webp 1280w" sizes="{sizes}" '
            f'width="{w}" height="{h}" alt=""{lz} decoding="async" />')

def feat_html(a):
    pts = ''.join(f'<li>{esc(p)}</li>' for p in a.get('points', []))
    return (f'<article class="feat rv" data-game="{esc(a["id"])}" tabindex="0" role="link" aria-label="Открыть {esc(a["name"])}"><span class="go" aria-hidden="true">{ARROW}</span>' + pic(a, '(max-width: 640px) 100vw, 1240px', 1280, 720)
            + f'<div class="feat-in"><span class="tag">{esc(a.get("tag") or "Начни здесь")}</span><h3>{esc(a["name"])}</h3><p>{esc(a.get("desc", ""))}</p>'
            + (f'<ul>{pts}</ul>' if pts else '')
            + '</div></article>')

def card_html(a, cls=''):
    return (f'<button type="button" class="card rv{cls}" data-game="{esc(a["id"])}"><span class="go" aria-hidden="true">{ARROW}</span>' + (f'<span class="kind">{esc(a["kind"])}</span>' if a.get('kind') else '') + '<span class="ph">'
            + pic(a, '(max-width: 960px) 50vw, 420px', 640, 360)
            + f'</span><span class="cap"><b>{esc(a["name"])}</b><small>{esc(a.get("desc", ""))}</small></span></button>')

def sig(lst):  # та же строка, что appsSig() в lobby.ts
    return '|'.join(f'{a["id"]}:{a["name"]}:{a.get("desc", "")}:{a.get("poster", "")}:{a.get("tag", "")}:{",".join(a.get("points", []))}:{a.get("kind", "")}' for a in lst)

secs = []
for s in A['sections']:
    lst = [x for x in apps if x.get('category', 'ours') == s['id'] and x is not feat]
    if not lst: continue
    head = '' if s['id'] == 'ours' else f'<h3 class="grp-h">{esc(s["title"])}</h3>'
    dup = card_html({**feat, 'kind': feat.get('tag') or 'Начни здесь', 'desc': 'Расти василисков и собирай яйца'}, ' feat-dup') if (feat and s['id'] == 'ours') else ''   # FEAT-DUP 04.12
    secs.append(f'<div class="grp">{head}<div class="grid">' + dup + ''.join(card_html(x) for x in lst) + '</div></div>')
grid_sig = sig([x for x in apps if x is not feat]) + '#' + '|'.join(s['id'] + ':' + s['title'] for s in A['sections'])

t = open('index.template.html', encoding='utf-8').read()
t = t.replace('<section class="wrap sec" id="start" aria-label="Начни здесь"><!--FEATURED-->',
              f'<section class="wrap sec" id="start" aria-label="Начни здесь" data-sig="{esc(sig([feat]) if feat else "")}">' + (feat_html(feat) if feat else ''))
t = t.replace('<div id="games-grid"><!--APPS-->', f'<div id="games-grid" data-sig="{esc(grid_sig)}">' + ''.join(secs))
t = t.replace('__NPROJ__', str(len([x for x in apps if x.get('category', 'ours') == 'ours'])))
t = t.replace('__FOOTAPPS__', ''.join(f'<li><button type="button" data-game="{esc(x["id"])}">{esc(x["name"])}</button></li>' for x in apps if x.get('category', 'ours') == 'ours'))
for key, fn in (('__LQIP__', 'public/assets/v5/hero-lqip.txt'), ('__LQIPM__', 'public/assets/v5/hero-m-lqip.txt')):
    try: t = t.replace(key, open(fn).read().strip())
    except FileNotFoundError: pass
open('index.html', 'w', encoding='utf-8').write(t)
b = t.encode(); print('index.html', len(b), 'gzip', len(gzip.compress(b, 9)))
