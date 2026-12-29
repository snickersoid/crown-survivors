// HUB-2912: один раз собрать public/apps.json, запасной список в src/apps.ts и правки l10n/index.ts под новую витрину.
// Запуск из client/: node tools/mk_hub.mjs   (потом node tools/hub_l10n.mjs, python3 make_index.py)
import fs from 'node:fs';
const src = fs.readFileSync('tools/hub_l10n.mjs', 'utf8');
const K = /const K = '([^']+)'/.exec(src)[1].split(' ');
const ru = eval(/\nru: (\[[\s\S]*?\]),\nen:/.exec(src)[1]);
const T = (k) => ru[K.indexOf(k)];
const old = JSON.parse(fs.readFileSync('public/apps.json', 'utf8'));
const by = Object.fromEntries(old.apps.map((a) => [a.id, a]));
const O = [['rubezh', 'games', 'Игра', 3, 1], ['obradovali', 'video', 'Видео', 2, 1], ['crownville', 'games', 'Игра', 2], ['lands', 'games', 'Игра', 3], ['vidik', 'video', 'Видео', 2], ['basilisk', 'games', 'Игра', 2], ['cards', 'games', 'Игра', 3], ['heart', 'serv', 'Сервис', 2], ['noobgems', 'serv', 'Маркет', 1], ['memberrewards', 'serv', 'Сервис', 1]];
const LINK = { rubezh: 'https://t.me/CrownRubezhBot?start=r_{ref}', obradovali: 'https://t.me/ObradovaliBot' };
// прямой вход со второго раза; у Видика своя прямая ссылка, у «Рубежа» нужна главная кнопка (Main Mini App) в BotFather
const DIRECT = { rubezh: 'https://t.me/CrownRubezhBot?startapp=r_{ref}', vidik: 'https://t.me/CrownVideoAI_Bot/vidik' };
const apps = O.map(([id, group, kind, n, isNew]) => {
  const a = by[id] || {}, k = id === 'memberrewards' ? 'mr' : id;
  const o = { id, group, kind, name: a.name || T(k + '_name'), desc: id === 'basilisk' ? 'Расти василисков и собирай яйца' : (a.desc || T(k + '_desc')), long: T(k + '_l'), icon: `assets/hub/${id}-1-480.webp`, shots: Array.from({ length: n }, (_, i) => `assets/hub/${id}-${i + 1}`), link: a.link || LINK[id], category: 'ours' };
  if (id !== 'obradovali') o.cover = `assets/hub/cv-${id}`;
  if (isNew) o.isNew = true;
  if (a.direct || DIRECT[id]) o.direct = a.direct || DIRECT[id];
  if (a._ref) o._ref = a._ref;
  if (id === 'obradovali') o._ref = 'Рефкод у бота свой (8 символов), TG id не подходит: ссылка без рефки';
  return o;
});
const data = {
  _comment: 'Витрина Crownville (HUB-2912): сетка проектов. Порядок в файле = порядок на экране, первая карточка большая. link: шаблон, {ref} = TG id пригласителя (иначе <ADMIN_TG_ID>). group: games | video | serv (вкладка). desc: одна строка под картинкой, long: текст в карточке. shots: кадры 16:9 без суффикса, нужны <shot>-480.webp и <shot>-800.webp. cover: обложка с героями без надписи (название рисует витрина), нет её: берётся первый кадр. isNew: плашка «Новое». hidden: скрыть. После правки: python3 make_index.py и пересборка; переводы: tools/hub_l10n.mjs.',
  _comment_direct: old._comment_direct,
  sections: old.sections, apps,
};
fs.writeFileSync('public/apps.json', JSON.stringify(data, null, 2) + '\n');

let s = fs.readFileSync('src/apps.ts', 'utf8');
const i0 = s.indexOf('  apps: ['), i1 = s.indexOf('\n  ],\n};', i0);
s = s.slice(0, i0) + '  apps: [\n' + apps.map(({ _ref, ...a }) => '    ' + JSON.stringify(a) + ',').join('\n') + s.slice(i1);
s = s.replace('kind?: string; link', "kind?: string; group?: 'games' | 'video' | 'serv' | string; long?: string; shots?: string[]; cover?: string; isNew?: boolean; link");
fs.writeFileSync('src/apps.ts', s);

let x = fs.readFileSync('src/l10n/index.ts', 'utf8');
x = x.replace("'Скоро': 'kind_soon' }", "'Скоро': 'kind_soon', 'Видео': 'kind_video' }");
x = x.replace('desc: dict[`${k}_desc`] || a.desc };', 'desc: dict[`${k}_desc`] || a.desc, long: dict[`${k}_l`] || a.long };');
if (!x.includes('kind_video') || !x.includes('_l`]')) throw new Error('l10n/index.ts не поправлен');
fs.writeFileSync('src/l10n/index.ts', x);
console.log('apps', apps.length);
