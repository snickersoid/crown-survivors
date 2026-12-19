# -*- coding: utf-8 -*-
"""Генерирует src/l10n/<lang>.json витрины. ru — отдельно в src/l10n/ru.json (идёт в основной чанк).
Запуск: python3 gen_l10n.py <папка client/src/l10n>"""
import json, sys, os, re

KEYS = """title me_aria invite_short wallet_short wallet_aria wallet_connect close inv_kicker inv_h inv_p inv_share inv_copy inv_story inv_note
crest_alt eyebrow h1 lead play all_projects start_aria eco_kicker projects_h projects_p about_kicker about_h contracts about_p
soc_kicker soc_h soc_p soc_crown_p soc_channel soc_chat soc_ie soc_ie_p soc_marina soc_marina_p soc_noob_p soc_pause soc_pause_p foot_p support
player guest open_x tag_start dup_desc sec_ours sec_partners kind_game kind_service kind_mining kind_market kind_soon
basilisk_desc basilisk_p1 basilisk_p2 basilisk_p3 crownville_desc lands_name lands_desc miner_desc cards_desc heart_desc noobgems_desc vidik_name vidik_desc mr_desc
share_text story_text no_link copied copy_fail invited_n invited_0 disconnect_q disconnect_q0
my_nft nft_loading nft_none nft_collection nft_market nft_all nft_fail""".split()

# ru: только строки, которые пишет скрипт (статическая разметка уже русская в index.template.html)
RU = {
 'wallet_short': 'Кошелёк', 'wallet_aria': 'Кошелёк TON', 'wallet_connect': 'Подключить кошелёк', 'inv_copy': 'Скопировать',
 'player': 'Игрок', 'guest': 'Гость', 'open_x': 'Открыть {name}', 'tag_start': 'Начни здесь', 'dup_desc': 'Расти василисков и собирай яйца',
 'share_text': 'Все игры Crownville в одном приложении: Basilisk, Crownville, Новые Земли, Crown Miner, Crown Cards и другие. Заходи!',
 'story_text': 'Все игры Crownville в одном приложении 👑', 'no_link': 'Откройте витрину в Telegram, чтобы получить ссылку',
 'copied': 'Скопировано', 'copy_fail': 'Не вышло — выделите ссылку', 'invited_0': 'Пригласи первого друга — он появится здесь 👑',
 'disconnect_q': 'Отключить кошелёк {addr}?', 'disconnect_q0': 'Отключить кошелёк?',
 'my_nft': 'Мои NFT', 'nft_loading': 'Загружаю…', 'nft_none': 'Пока нет NFT CROWN', 'nft_collection': 'Коллекция', 'nft_market': 'Маркет NoobGems',
 'nft_all': 'Показать все', 'nft_fail': 'Не удалось загрузить NFT, попробуй позже',
}

L = {}
L['en'] = [
'Crownville Corp — games and services on Telegram','Invite a friend','Invite','Wallet','TON wallet','Connect wallet','Close','Invite a friend','One link for all our games',
'Your friend opens Crownville Survivors with your link and becomes your referral in every one of our games they launch from here. And for your friend’s first purchase in Basilisk you get <b class="gold">+500&nbsp;🥚</b>.',
'Share','Copy','Post to story','This link is personal: it contains your Telegram ID.',
'Crownville Corp crest','Games · NFT · CROWN','A kingdom of games <em>on&nbsp;Telegram</em>',
'A studio of games and digital services on the TON blockchain. Everything opens right in Telegram — no app installs, with one account and wallet.',
'Play Basilisk','All projects','Start here','Ecosystem','Our projects','Each project opens in Telegram with one tap. Your account and wallet are shared.','About us','One ecosystem','Collection smart contracts on the TON blockchain:',
'All Crownville Corp projects run on one Telegram account and one TON wallet, and the shared CROWN token links the games together. NFTs from our collections are kept in your wallet — you can check them on the blockchain and sell them on our own marketplace, NoobGems.',
'Follow us','Our channels','Official pages of Crownville Corp projects.','Games, the token and ecosystem news','Channel','Chat','Ingrid & Erik','A series about a couple from Crownville','Marina Swim','A freediver’s underwater stories','The ecosystem’s NFT marketplace','Knopka Pauza','Kind cartoons for children','Games and services on Telegram · © 2026','Support',
'Player','Guest','Open {name}','Start here','Raise basilisks and collect eggs','Our projects','Partners','Game','Service','Mining','Market','Soon',
'Raise basilisks, collect precious eggs and claim rewards in CROWN.','Play right in Telegram','Eggs, a crusher and a market','Rewards in the CROWN token','Build a kingdom and lead an army','New Lands','An open world to explore','CROWN token mining','Card duels and an NFT deck','Cards and gifts for loved ones','The ecosystem’s NFT marketplace','CROWN Vidik','AI cinema in Telegram: films and series','Telegram tasks with rewards in TON',
'All Crownville games in one app: Basilisk, Crownville, New Lands, Crown Miner, Crown Cards and others. Join in!','All Crownville games in one app 👑','Open the showcase in Telegram to get your link','Copied','Didn’t work — select the link','Friends you’ve invited: {n} 👑','Invite your first friend — they’ll show up here 👑','Disconnect wallet {addr}?','Disconnect wallet?',
'My NFTs','Loading…','No CROWN NFTs yet','Collection','NoobGems market','Show all','Couldn’t load NFTs, try again later']

L['uk'] = [
'Crownville Corp — ігри та сервіси в Telegram','Запросити друга','Запросити','Гаманець','Гаманець TON','Підключити гаманець','Закрити','Запроси друга','Одне посилання — на всі наші ігри',
'Друг відкриває Crownville Survivors за твоїм посиланням і стає твоїм рефералом у кожній нашій грі, яку запустить звідси. А за першу покупку друга в Basilisk тобі <b class="gold">+500&nbsp;🥚</b>.',
'Поділитися','Скопіювати','Опублікувати в сторіз','Посилання особисте: у ньому твій Telegram ID.',
'Герб Crownville Corp','Ігри · NFT · CROWN','Королівство ігор <em>в&nbsp;Telegram</em>',
'Студія ігор і цифрових сервісів на блокчейні TON. Усе відкривається прямо в Telegram — без встановлення застосунків, з одним акаунтом і гаманцем.',
'Грати в Basilisk','Усі проєкти','Почни тут','Екосистема','Наші проєкти','Кожен проєкт відкривається в Telegram одним дотиком. Акаунт і гаманець — спільні.','Про компанію','Одна екосистема','Смартконтракти колекцій у блокчейні TON:',
'Усі проєкти Crownville Corp працюють на одному акаунті Telegram і одному гаманці TON, а спільний токен CROWN пов’язує ігри між собою. NFT наших колекцій зберігаються у вашому гаманці — їх можна перевірити в блокчейні та продати на власному маркеті NoobGems.',
'Ми в соцмережах','Наші канали','Офіційні сторінки проєктів Crownville Corp.','Ігри, токен і новини екосистеми','Канал','Чат','Інгрід і Ерік','Серіал про пару з Crownville','Марина Свім','Підводні історії фридайвера','NFT-маркет екосистеми','Кнопка Пауза','Добрі мультики для дітей','Ігри та сервіси в Telegram · © 2026','Підтримка',
'Гравець','Гість','Відкрити {name}','Почни тут','Вирощуй василісків і збирай яйця','Наші проєкти','Партнери','Гра','Сервіс','Майнінг','Маркет','Скоро',
'Вирощуй василісків, збирай дорогоцінні яйця та забирай нагороди в CROWN.','Грай прямо в Telegram','Яйця, дробарка і ринок','Нагороди в токені CROWN','Будуй королівство та веди армію','Нові Землі','Відкритий світ для досліджень','Майнінг токена CROWN','Карткові дуелі та NFT-колода','Листівки й подарунки близьким','NFT-маркет екосистеми','CROWN Відик','ШІ-кіно в Telegram: фільми та серіали','Завдання в Telegram з нагородами в TON',
'Усі ігри Crownville в одному застосунку: Basilisk, Crownville, Нові Землі, Crown Miner, Crown Cards та інші. Заходь!','Усі ігри Crownville в одному застосунку 👑','Відкрийте вітрину в Telegram, щоб отримати посилання','Скопійовано','Не вийшло — виділіть посилання','Запрошені тобою друзі: {n} 👑','Запроси першого друга — він з’явиться тут 👑','Відключити гаманець {addr}?','Відключити гаманець?',
'Мої NFT','Завантажую…','Поки немає NFT CROWN','Колекція','Маркет NoobGems','Показати всі','Не вдалося завантажити NFT, спробуй пізніше']

L['es'] = [
'Crownville Corp — juegos y servicios en Telegram','Invitar a un amigo','Invitar','Cartera','Cartera TON','Conectar cartera','Cerrar','Invita a un amigo','Un solo enlace para todos nuestros juegos',
'Tu amigo abre Crownville Survivors con tu enlace y pasa a ser tu referido en cada uno de nuestros juegos que inicie desde aquí. Y por la primera compra de tu amigo en Basilisk recibes <b class="gold">+500&nbsp;🥚</b>.',
'Compartir','Copiar','Publicar en historia','El enlace es personal: contiene tu ID de Telegram.',
'Escudo de Crownville Corp','Juegos · NFT · CROWN','Un reino de juegos <em>en&nbsp;Telegram</em>',
'Estudio de juegos y servicios digitales en la blockchain TON. Todo se abre directamente en Telegram: sin instalar aplicaciones, con una sola cuenta y cartera.',
'Jugar a Basilisk','Todos los proyectos','Empieza aquí','Ecosistema','Nuestros proyectos','Cada proyecto se abre en Telegram con un toque. La cuenta y la cartera son comunes.','Sobre nosotros','Un solo ecosistema','Contratos inteligentes de las colecciones en la blockchain TON:',
'Todos los proyectos de Crownville Corp funcionan con una cuenta de Telegram y una cartera TON, y el token común CROWN conecta los juegos entre sí. Los NFT de nuestras colecciones se guardan en tu cartera: puedes verificarlos en la blockchain y venderlos en nuestro propio mercado, NoobGems.',
'En redes sociales','Nuestros canales','Páginas oficiales de los proyectos de Crownville Corp.','Juegos, token y noticias del ecosistema','Canal','Chat','Ingrid y Erik','Serie sobre una pareja de Crownville','Marina Swim','Historias submarinas de una apneísta','Mercado NFT del ecosistema','Knopka Pauza','Dibujos animados amables para niños','Juegos y servicios en Telegram · © 2026','Soporte',
'Jugador','Invitado','Abrir {name}','Empieza aquí','Cría basiliscos y recoge huevos','Nuestros proyectos','Socios','Juego','Servicio','Minería','Mercado','Pronto',
'Cría basiliscos, recoge huevos preciosos y reclama recompensas en CROWN.','Juega directamente en Telegram','Huevos, trituradora y mercado','Recompensas en el token CROWN','Construye un reino y dirige un ejército','New Lands','Un mundo abierto para explorar','Minería del token CROWN','Duelos de cartas y baraja NFT','Postales y regalos para tus seres queridos','Mercado NFT del ecosistema','CROWN Vidik','Cine con IA en Telegram: películas y series','Tareas en Telegram con recompensas en TON',
'Todos los juegos de Crownville en una sola app: Basilisk, Crownville, New Lands, Crown Miner, Crown Cards y más. ¡Entra!','Todos los juegos de Crownville en una sola app 👑','Abre el escaparate en Telegram para obtener tu enlace','Copiado','No se pudo: selecciona el enlace','Amigos que has invitado: {n} 👑','Invita a tu primer amigo: aparecerá aquí 👑','¿Desconectar la cartera {addr}?','¿Desconectar la cartera?',
'Mis NFT','Cargando…','Aún no hay NFT de CROWN','Colección','Mercado NoobGems','Mostrar todos','No se pudieron cargar los NFT, inténtalo más tarde']

L['pt'] = [
'Crownville Corp — jogos e serviços no Telegram','Convidar um amigo','Convidar','Carteira','Carteira TON','Conectar carteira','Fechar','Convide um amigo','Um só link para todos os nossos jogos',
'Seu amigo abre o Crownville Survivors pelo seu link e se torna seu indicado em cada um dos nossos jogos que ele iniciar por aqui. E pela primeira compra do amigo no Basilisk você ganha <b class="gold">+500&nbsp;🥚</b>.',
'Compartilhar','Copiar','Postar nos stories','O link é pessoal: ele contém o seu ID do Telegram.',
'Brasão da Crownville Corp','Jogos · NFT · CROWN','Um reino de jogos <em>no&nbsp;Telegram</em>',
'Estúdio de jogos e serviços digitais na blockchain TON. Tudo abre direto no Telegram: sem instalar aplicativos, com uma só conta e carteira.',
'Jogar Basilisk','Todos os projetos','Comece aqui','Ecossistema','Nossos projetos','Cada projeto abre no Telegram com um toque. A conta e a carteira são as mesmas.','Sobre a empresa','Um só ecossistema','Contratos inteligentes das coleções na blockchain TON:',
'Todos os projetos da Crownville Corp funcionam com uma conta do Telegram e uma carteira TON, e o token comum CROWN liga os jogos entre si. Os NFTs das nossas coleções ficam na sua carteira: você pode conferi-los na blockchain e vendê-los no nosso próprio mercado, o NoobGems.',
'Nas redes sociais','Nossos canais','Páginas oficiais dos projetos da Crownville Corp.','Jogos, token e notícias do ecossistema','Canal','Chat','Ingrid e Erik','Série sobre um casal de Crownville','Marina Swim','Histórias submarinas de uma mergulhadora livre','Mercado NFT do ecossistema','Knopka Pauza','Desenhos gentis para crianças','Jogos e serviços no Telegram · © 2026','Suporte',
'Jogador','Visitante','Abrir {name}','Comece aqui','Crie basiliscos e colete ovos','Nossos projetos','Parceiros','Jogo','Serviço','Mineração','Mercado','Em breve',
'Crie basiliscos, colete ovos preciosos e resgate recompensas em CROWN.','Jogue direto no Telegram','Ovos, triturador e mercado','Recompensas no token CROWN','Construa um reino e comande um exército','New Lands','Um mundo aberto para explorar','Mineração do token CROWN','Duelos de cartas e baralho NFT','Cartões e presentes para quem você ama','Mercado NFT do ecossistema','CROWN Vidik','Cinema de IA no Telegram: filmes e séries','Tarefas no Telegram com recompensas em TON',
'Todos os jogos Crownville em um só app: Basilisk, Crownville, New Lands, Crown Miner, Crown Cards e outros. Entre!','Todos os jogos Crownville em um só app 👑','Abra a vitrine no Telegram para receber o seu link','Copiado','Não deu certo: selecione o link','Amigos que você convidou: {n} 👑','Convide o primeiro amigo: ele vai aparecer aqui 👑','Desconectar a carteira {addr}?','Desconectar a carteira?',
'Meus NFTs','Carregando…','Ainda não há NFTs CROWN','Coleção','Mercado NoobGems','Mostrar todos','Não foi possível carregar os NFTs, tente mais tarde']

L['de'] = [
'Crownville Corp — Spiele und Dienste in Telegram','Freund einladen','Einladen','Wallet','TON-Wallet','Wallet verbinden','Schließen','Lade einen Freund ein','Ein Link für alle unsere Spiele',
'Dein Freund öffnet Crownville Survivors über deinen Link und wird in jedem unserer Spiele, das er von hier aus startet, dein Referral. Und für den ersten Kauf deines Freundes in Basilisk bekommst du <b class="gold">+500&nbsp;🥚</b>.',
'Teilen','Kopieren','In der Story posten','Der Link ist persönlich: Er enthält deine Telegram-ID.',
'Wappen von Crownville Corp','Spiele · NFT · CROWN','Ein Königreich der Spiele <em>in&nbsp;Telegram</em>',
'Studio für Spiele und digitale Dienste auf der TON-Blockchain. Alles öffnet sich direkt in Telegram – ohne App-Installation, mit einem Konto und einer Wallet.',
'Basilisk spielen','Alle Projekte','Hier starten','Ökosystem','Unsere Projekte','Jedes Projekt öffnet sich in Telegram mit einem Tipp. Konto und Wallet gelten für alle.','Über uns','Ein Ökosystem','Smart Contracts der Kollektionen auf der TON-Blockchain:',
'Alle Projekte von Crownville Corp laufen über ein Telegram-Konto und eine TON-Wallet, und der gemeinsame CROWN-Token verbindet die Spiele miteinander. Die NFTs unserer Kollektionen liegen in deiner Wallet – du kannst sie auf der Blockchain prüfen und auf unserem eigenen Marktplatz NoobGems verkaufen.',
'Social Media','Unsere Kanäle','Offizielle Seiten der Projekte von Crownville Corp.','Spiele, Token und Neuigkeiten aus dem Ökosystem','Kanal','Chat','Ingrid & Erik','Serie über ein Paar aus Crownville','Marina Swim','Unterwassergeschichten einer Freitaucherin','NFT-Marktplatz des Ökosystems','Knopka Pauza','Liebevolle Zeichentrickfilme für Kinder','Spiele und Dienste in Telegram · © 2026','Support',
'Spieler','Gast','{name} öffnen','Hier starten','Züchte Basilisken und sammle Eier','Unsere Projekte','Partner','Spiel','Dienst','Mining','Markt','Bald',
'Züchte Basilisken, sammle kostbare Eier und hol dir Belohnungen in CROWN.','Spiel direkt in Telegram','Eier, Brecher und Markt','Belohnungen im CROWN-Token','Baue ein Königreich und führe eine Armee','New Lands','Eine offene Welt zum Erkunden','Mining des CROWN-Tokens','Kartenduelle und NFT-Deck','Grußkarten und Geschenke für deine Liebsten','NFT-Marktplatz des Ökosystems','CROWN Vidik','KI-Kino in Telegram: Filme und Serien','Aufgaben in Telegram mit Belohnungen in TON',
'Alle Crownville-Spiele in einer App: Basilisk, Crownville, New Lands, Crown Miner, Crown Cards und weitere. Komm rein!','Alle Crownville-Spiele in einer App 👑','Öffne die Übersicht in Telegram, um deinen Link zu bekommen','Kopiert','Hat nicht geklappt – markiere den Link','Von dir eingeladene Freunde: {n} 👑','Lade deinen ersten Freund ein – er erscheint dann hier 👑','Wallet {addr} trennen?','Wallet trennen?',
'Meine NFTs','Wird geladen…','Noch keine CROWN-NFTs','Kollektion','NoobGems-Markt','Alle anzeigen','NFTs konnten nicht geladen werden, versuch es später']

L['tr'] = [
'Crownville Corp — Telegram’da oyunlar ve hizmetler','Arkadaş davet et','Davet et','Cüzdan','TON cüzdanı','Cüzdan bağla','Kapat','Arkadaşını davet et','Tüm oyunlarımız için tek bağlantı',
'Arkadaşın Crownville Survivors’ı senin bağlantınla açar ve buradan başlatacağı her oyunumuzda senin referansın olur. Arkadaşının Basilisk’teki ilk alışverişi için de sana <b class="gold">+500&nbsp;🥚</b>.',
'Paylaş','Kopyala','Hikâyede paylaş','Bağlantı kişiseldir: içinde Telegram ID’n var.',
'Crownville Corp arması','Oyunlar · NFT · CROWN','Oyunlar krallığı <em>Telegram’da</em>',
'TON blok zincirinde oyun ve dijital hizmet stüdyosu. Her şey doğrudan Telegram’da açılır: uygulama kurmadan, tek hesap ve tek cüzdanla.',
'Basilisk oyna','Tüm projeler','Buradan başla','Ekosistem','Projelerimiz','Her proje Telegram’da tek dokunuşla açılır. Hesap ve cüzdan ortaktır.','Hakkımızda','Tek ekosistem','TON blok zincirindeki koleksiyon akıllı sözleşmeleri:',
'Crownville Corp’un tüm projeleri tek Telegram hesabı ve tek TON cüzdanıyla çalışır; ortak CROWN token’ı da oyunları birbirine bağlar. Koleksiyonlarımızın NFT’leri senin cüzdanında durur: onları blok zincirinde kontrol edebilir ve kendi pazarımız NoobGems’te satabilirsin.',
'Sosyal medyada biz','Kanallarımız','Crownville Corp projelerinin resmi sayfaları.','Oyunlar, token ve ekosistem haberleri','Kanal','Sohbet','Ingrid ve Erik','Crownville’li bir çiftin dizisi','Marina Swim','Bir serbest dalışçının su altı hikâyeleri','Ekosistemin NFT pazarı','Knopka Pauza','Çocuklar için sevgi dolu çizgi filmler','Telegram’da oyunlar ve hizmetler · © 2026','Destek',
'Oyuncu','Misafir','{name} aç','Buradan başla','Basilisk yetiştir, yumurta topla','Projelerimiz','Ortaklar','Oyun','Hizmet','Madencilik','Pazar','Yakında',
'Basilisk yetiştir, değerli yumurtalar topla ve CROWN ödüllerini al.','Doğrudan Telegram’da oyna','Yumurtalar, kırıcı ve pazar','CROWN token’ıyla ödüller','Krallık kur, orduna önderlik et','New Lands','Keşfedilecek açık dünya','CROWN token madenciliği','Kart düelloları ve NFT destesi','Sevdiklerine kartlar ve hediyeler','Ekosistemin NFT pazarı','CROWN Vidik','Telegram’da yapay zekâ sineması: filmler ve diziler','TON ödüllü Telegram görevleri',
'Tüm Crownville oyunları tek uygulamada: Basilisk, Crownville, New Lands, Crown Miner, Crown Cards ve diğerleri. Gel!','Tüm Crownville oyunları tek uygulamada 👑','Bağlantını almak için vitrini Telegram’da aç','Kopyalandı','Olmadı: bağlantıyı seç','Davet ettiğin arkadaşlar: {n} 👑','İlk arkadaşını davet et: burada görünecek 👑','{addr} cüzdanının bağlantısı kesilsin mi?','Cüzdan bağlantısı kesilsin mi?',
'NFT’lerim','Yükleniyor…','Henüz CROWN NFT’si yok','Koleksiyon','NoobGems pazarı','Tümünü göster','NFT’ler yüklenemedi, daha sonra dene']

L['id'] = [
'Crownville Corp — game dan layanan di Telegram','Undang teman','Undang','Dompet','Dompet TON','Hubungkan dompet','Tutup','Undang teman','Satu tautan untuk semua game kami',
'Temanmu membuka Crownville Survivors lewat tautanmu dan menjadi referalmu di setiap game kami yang ia jalankan dari sini. Dan untuk pembelian pertama temanmu di Basilisk kamu mendapat <b class="gold">+500&nbsp;🥚</b>.',
'Bagikan','Salin','Unggah ke story','Tautan ini pribadi: berisi ID Telegram-mu.',
'Lambang Crownville Corp','Game · NFT · CROWN','Kerajaan game <em>di&nbsp;Telegram</em>',
'Studio game dan layanan digital di blockchain TON. Semuanya terbuka langsung di Telegram — tanpa memasang aplikasi, dengan satu akun dan dompet.',
'Main Basilisk','Semua proyek','Mulai di sini','Ekosistem','Proyek kami','Setiap proyek terbuka di Telegram dengan satu ketukan. Akun dan dompetnya sama.','Tentang kami','Satu ekosistem','Smart contract koleksi di blockchain TON:',
'Semua proyek Crownville Corp berjalan dengan satu akun Telegram dan satu dompet TON, dan token bersama CROWN menghubungkan game-game tersebut. NFT dari koleksi kami tersimpan di dompetmu — bisa diperiksa di blockchain dan dijual di pasar kami sendiri, NoobGems.',
'Media sosial kami','Saluran kami','Halaman resmi proyek Crownville Corp.','Game, token, dan berita ekosistem','Saluran','Obrolan','Ingrid & Erik','Serial tentang pasangan dari Crownville','Marina Swim','Kisah bawah air seorang penyelam bebas','Pasar NFT ekosistem','Knopka Pauza','Kartun yang ramah untuk anak-anak','Game dan layanan di Telegram · © 2026','Dukungan',
'Pemain','Tamu','Buka {name}','Mulai di sini','Besarkan basilisk dan kumpulkan telur','Proyek kami','Mitra','Game','Layanan','Mining','Pasar','Segera',
'Besarkan basilisk, kumpulkan telur berharga, dan ambil hadiah dalam CROWN.','Main langsung di Telegram','Telur, mesin penghancur, dan pasar','Hadiah dalam token CROWN','Bangun kerajaan dan pimpin pasukan','New Lands','Dunia terbuka untuk dijelajahi','Mining token CROWN','Duel kartu dan dek NFT','Kartu ucapan dan hadiah untuk orang tersayang','Pasar NFT ekosistem','CROWN Vidik','Sinema AI di Telegram: film dan serial','Tugas di Telegram dengan hadiah dalam TON',
'Semua game Crownville dalam satu aplikasi: Basilisk, Crownville, New Lands, Crown Miner, Crown Cards, dan lainnya. Ayo masuk!','Semua game Crownville dalam satu aplikasi 👑','Buka etalase di Telegram untuk mendapatkan tautanmu','Tersalin','Gagal — pilih tautannya','Teman yang sudah kamu undang: {n} 👑','Undang teman pertamamu — ia akan muncul di sini 👑','Putuskan dompet {addr}?','Putuskan dompet?',
'NFT saya','Memuat…','Belum ada NFT CROWN','Koleksi','Pasar NoobGems','Tampilkan semua','Gagal memuat NFT, coba lagi nanti']

L['vi'] = [
'Crownville Corp — trò chơi và dịch vụ trên Telegram','Mời bạn bè','Mời','Ví','Ví TON','Kết nối ví','Đóng','Mời bạn bè','Một liên kết cho tất cả trò chơi của chúng tôi',
'Bạn của bạn mở Crownville Survivors bằng liên kết của bạn và trở thành người được bạn giới thiệu trong mọi trò chơi của chúng tôi mà họ mở từ đây. Và với lần mua đầu tiên của bạn ấy trong Basilisk, bạn nhận <b class="gold">+500&nbsp;🥚</b>.',
'Chia sẻ','Sao chép','Đăng lên tin','Liên kết này là riêng của bạn: trong đó có ID Telegram của bạn.',
'Huy hiệu Crownville Corp','Trò chơi · NFT · CROWN','Vương quốc trò chơi <em>trên&nbsp;Telegram</em>',
'Studio trò chơi và dịch vụ số trên blockchain TON. Mọi thứ mở ngay trong Telegram — không cần cài ứng dụng, chỉ một tài khoản và một ví.',
'Chơi Basilisk','Tất cả dự án','Bắt đầu tại đây','Hệ sinh thái','Dự án của chúng tôi','Mỗi dự án mở trong Telegram chỉ với một chạm. Tài khoản và ví dùng chung.','Về chúng tôi','Một hệ sinh thái','Hợp đồng thông minh của các bộ sưu tập trên blockchain TON:',
'Tất cả dự án của Crownville Corp hoạt động trên một tài khoản Telegram và một ví TON, còn token chung CROWN liên kết các trò chơi với nhau. NFT thuộc bộ sưu tập của chúng tôi nằm trong ví của bạn — bạn có thể kiểm tra trên blockchain và bán trên chợ riêng của chúng tôi, NoobGems.',
'Mạng xã hội','Kênh của chúng tôi','Trang chính thức của các dự án Crownville Corp.','Trò chơi, token và tin tức hệ sinh thái','Kênh','Nhóm chat','Ingrid & Erik','Loạt phim về một cặp đôi ở Crownville','Marina Swim','Chuyện dưới nước của một thợ lặn tự do','Chợ NFT của hệ sinh thái','Knopka Pauza','Phim hoạt hình hiền hòa cho trẻ em','Trò chơi và dịch vụ trên Telegram · © 2026','Hỗ trợ',
'Người chơi','Khách','Mở {name}','Bắt đầu tại đây','Nuôi basilisk và thu thập trứng','Dự án của chúng tôi','Đối tác','Trò chơi','Dịch vụ','Đào coin','Chợ','Sắp ra mắt',
'Nuôi basilisk, thu thập trứng quý và nhận thưởng bằng CROWN.','Chơi ngay trong Telegram','Trứng, máy nghiền và chợ','Phần thưởng bằng token CROWN','Xây vương quốc và dẫn dắt quân đội','New Lands','Thế giới mở để khám phá','Đào token CROWN','Đấu bài và bộ bài NFT','Thiệp và quà cho người thân yêu','Chợ NFT của hệ sinh thái','CROWN Vidik','Điện ảnh AI trên Telegram: phim lẻ và phim bộ','Nhiệm vụ trên Telegram với phần thưởng bằng TON',
'Tất cả trò chơi Crownville trong một ứng dụng: Basilisk, Crownville, New Lands, Crown Miner, Crown Cards và nhiều trò khác. Vào chơi nhé!','Tất cả trò chơi Crownville trong một ứng dụng 👑','Hãy mở trang này trong Telegram để nhận liên kết','Đã sao chép','Không được — hãy chọn liên kết','Số bạn bè bạn đã mời: {n} 👑','Mời người bạn đầu tiên — bạn ấy sẽ hiện ở đây 👑','Ngắt kết nối ví {addr}?','Ngắt kết nối ví?',
'NFT của tôi','Đang tải…','Chưa có NFT CROWN','Bộ sưu tập','Chợ NoobGems','Xem tất cả','Không tải được NFT, hãy thử lại sau']

L['zh'] = [
'Crownville Corp — Telegram 上的游戏与服务','邀请好友','邀请','钱包','TON 钱包','连接钱包','关闭','邀请好友','一个链接，通往我们的所有游戏',
'好友通过你的链接打开 Crownville Survivors，之后从这里启动的每一款我们的游戏中，他都会成为你的下线。好友在 Basilisk 首次购买时，你可获得 <b class="gold">+500&nbsp;🥚</b>。',
'分享','复制','发布到动态','这是你的专属链接：其中包含你的 Telegram ID。',
'Crownville Corp 徽章','游戏 · NFT · CROWN','游戏王国 <em>尽在&nbsp;Telegram</em>',
'基于 TON 区块链的游戏与数字服务工作室。一切直接在 Telegram 中打开——无需安装应用，一个账号、一个钱包即可。',
'玩 Basilisk','全部项目','从这里开始','生态系统','我们的项目','每个项目在 Telegram 中轻点即开。账号和钱包通用。','关于我们','同一个生态系统','TON 区块链上的收藏系列智能合约：',
'Crownville Corp 的所有项目使用同一个 Telegram 账号和同一个 TON 钱包，通用代币 CROWN 把各款游戏连接在一起。我们收藏系列的 NFT 保存在你的钱包中——可以在区块链上查验，并在我们自己的市场 NoobGems 出售。',
'社交媒体','我们的频道','Crownville Corp 各项目的官方页面。','游戏、代币与生态动态','频道','群聊','Ingrid 与 Erik','讲述一对 Crownville 情侣的剧集','Marina Swim','一位自由潜水者的水下故事','生态系统的 NFT 市场','Knopka Pauza','温馨的儿童动画片','Telegram 上的游戏与服务 · © 2026','客服支持',
'玩家','访客','打开 {name}','从这里开始','培育蛇怪，收集蛋','我们的项目','合作伙伴','游戏','服务','挖矿','市场','即将推出',
'培育蛇怪，收集珍贵的蛋，领取 CROWN 奖励。','直接在 Telegram 里玩','蛋、粉碎机和市场','以 CROWN 代币发放奖励','建造王国，统率军队','New Lands','可供探索的开放世界','CROWN 代币挖矿','卡牌对决与 NFT 牌组','送给亲友的贺卡和礼物','生态系统的 NFT 市场','CROWN Vidik','Telegram 里的 AI 影院：电影和剧集','Telegram 任务，奖励为 TON',
'Crownville 全部游戏汇集于一个应用：Basilisk、Crownville、New Lands、Crown Miner、Crown Cards 等。快来！','Crownville 全部游戏汇集于一个应用 👑','请在 Telegram 中打开本页以获取链接','已复制','复制失败——请手动选中链接','你已邀请的好友：{n} 👑','邀请第一位好友——他会显示在这里 👑','断开钱包 {addr}？','断开钱包？',
'我的 NFT','加载中…','暂无 CROWN NFT','收藏系列','NoobGems 市场','显示全部','NFT 加载失败，请稍后再试']

L['ja'] = [
'Crownville Corp — Telegramのゲームとサービス','友だちを招待','招待','ウォレット','TONウォレット','ウォレットを接続','閉じる','友だちを招待しよう','リンクひとつで、すべてのゲームへ',
'友だちがあなたのリンクから Crownville Survivors を開くと、ここから起動する当社のすべてのゲームで、あなたの紹介ユーザーになります。さらに、友だちが Basilisk で初めて購入すると、あなたに <b class="gold">+500&nbsp;🥚</b>。',
'共有','コピー','ストーリーに投稿','このリンクはあなた専用です。Telegram ID が含まれています。',
'Crownville Corp の紋章','ゲーム · NFT · CROWN','ゲームの王国 <em>Telegramで</em>',
'TONブロックチェーン上のゲームとデジタルサービスのスタジオです。すべて Telegram 内でそのまま開けます。アプリのインストールは不要、アカウントとウォレットはひとつだけ。',
'Basiliskで遊ぶ','すべてのプロジェクト','ここから始める','エコシステム','私たちのプロジェクト','どのプロジェクトも Telegram でワンタップで開きます。アカウントとウォレットは共通です。','会社について','ひとつのエコシステム','TONブロックチェーン上のコレクションのスマートコントラクト：',
'Crownville Corp のすべてのプロジェクトは、ひとつの Telegram アカウントとひとつの TON ウォレットで動き、共通トークン CROWN がゲーム同士をつないでいます。当社コレクションの NFT はあなたのウォレットに保管され、ブロックチェーンで確認でき、自社マーケット NoobGems で販売できます。',
'SNS','公式チャンネル','Crownville Corp 各プロジェクトの公式ページです。','ゲーム、トークン、エコシステムのニュース','チャンネル','チャット','Ingrid と Erik','Crownville のカップルを描くシリーズ','Marina Swim','フリーダイバーの水中ストーリー','エコシステムのNFTマーケット','Knopka Pauza','子ども向けのやさしいアニメ','Telegramのゲームとサービス · © 2026','サポート',
'プレイヤー','ゲスト','{name} を開く','ここから始める','バジリスクを育てて卵を集めよう','私たちのプロジェクト','パートナー','ゲーム','サービス','マイニング','マーケット','近日公開',
'バジリスクを育て、貴重な卵を集めて、CROWN の報酬を受け取ろう。','Telegramですぐ遊べる','卵、クラッシャー、マーケット','CROWNトークンの報酬','王国を築き、軍を率いる','New Lands','探索できるオープンワールド','CROWNトークンのマイニング','カードバトルとNFTデッキ','大切な人へのカードとギフト','エコシステムのNFTマーケット','CROWN Vidik','TelegramのAIシネマ：映画とドラマ','TONの報酬がもらえるTelegramタスク',
'Crownville の全ゲームがひとつのアプリに：Basilisk、Crownville、New Lands、Crown Miner、Crown Cards ほか。ぜひ来てね！','Crownville の全ゲームがひとつのアプリに 👑','リンクを受け取るには、Telegramで開いてください','コピーしました','失敗しました。リンクを選択してください','招待した友だち：{n} 👑','最初の友だちを招待しよう。ここに表示されます 👑','ウォレット {addr} の接続を解除しますか？','ウォレットの接続を解除しますか？',
'マイNFT','読み込み中…','CROWNのNFTはまだありません','コレクション','NoobGemsマーケット','すべて表示','NFTを読み込めませんでした。あとでお試しください']

L['ko'] = [
'Crownville Corp — Telegram의 게임과 서비스','친구 초대','초대','지갑','TON 지갑','지갑 연결','닫기','친구를 초대하세요','링크 하나로 모든 게임까지',
'친구가 내 링크로 Crownville Survivors를 열면, 여기에서 실행하는 모든 자사 게임에서 내 추천 친구가 됩니다. 그리고 친구가 Basilisk에서 첫 구매를 하면 <b class="gold">+500&nbsp;🥚</b>를 받습니다.',
'공유','복사','스토리에 올리기','개인 링크입니다. 내 Telegram ID가 들어 있어요.',
'Crownville Corp 문장','게임 · NFT · CROWN','게임 왕국 <em>Telegram에서</em>',
'TON 블록체인 기반의 게임 및 디지털 서비스 스튜디오입니다. 모든 것이 Telegram에서 바로 열립니다. 앱 설치 없이, 하나의 계정과 지갑으로.',
'Basilisk 플레이','모든 프로젝트','여기서 시작','생태계','우리 프로젝트','모든 프로젝트는 Telegram에서 한 번 터치로 열립니다. 계정과 지갑은 공통입니다.','회사 소개','하나의 생태계','TON 블록체인의 컬렉션 스마트 컨트랙트:',
'Crownville Corp의 모든 프로젝트는 하나의 Telegram 계정과 하나의 TON 지갑으로 작동하며, 공통 토큰 CROWN이 게임들을 서로 연결합니다. 우리 컬렉션의 NFT는 내 지갑에 보관되며, 블록체인에서 확인하고 자체 마켓 NoobGems에서 판매할 수 있습니다.',
'소셜 미디어','우리 채널','Crownville Corp 프로젝트의 공식 페이지입니다.','게임, 토큰, 생태계 소식','채널','채팅','Ingrid와 Erik','Crownville 커플의 이야기를 담은 시리즈','Marina Swim','프리다이버의 수중 이야기','생태계 NFT 마켓','Knopka Pauza','아이들을 위한 따뜻한 만화','Telegram의 게임과 서비스 · © 2026','고객 지원',
'플레이어','게스트','{name} 열기','여기서 시작','바실리스크를 키우고 알을 모으세요','우리 프로젝트','파트너','게임','서비스','채굴','마켓','출시 예정',
'바실리스크를 키우고 귀한 알을 모아 CROWN 보상을 받으세요.','Telegram에서 바로 플레이','알, 분쇄기, 마켓','CROWN 토큰 보상','왕국을 세우고 군대를 이끄세요','New Lands','탐험하는 오픈 월드','CROWN 토큰 채굴','카드 대결과 NFT 덱','소중한 사람을 위한 카드와 선물','생태계 NFT 마켓','CROWN Vidik','Telegram의 AI 시네마: 영화와 시리즈','TON 보상이 있는 Telegram 미션',
'Crownville의 모든 게임을 한 앱에서: Basilisk, Crownville, New Lands, Crown Miner, Crown Cards 등. 놀러 오세요!','Crownville의 모든 게임을 한 앱에서 👑','링크를 받으려면 Telegram에서 열어 주세요','복사됨','실패했습니다. 링크를 직접 선택해 주세요','초대한 친구: {n} 👑','첫 친구를 초대하세요. 여기에 표시됩니다 👑','지갑 {addr} 연결을 해제할까요?','지갑 연결을 해제할까요?',
'내 NFT','불러오는 중…','아직 CROWN NFT가 없습니다','컬렉션','NoobGems 마켓','모두 보기','NFT를 불러오지 못했습니다. 나중에 다시 시도하세요']

L['hi'] = [
'Crownville Corp — Telegram पर गेम और सेवाएँ','दोस्त को आमंत्रित करें','आमंत्रण','वॉलेट','TON वॉलेट','वॉलेट जोड़ें','बंद करें','दोस्त को बुलाओ','एक लिंक — हमारे सभी गेम के लिए',
'तुम्हारा दोस्त तुम्हारे लिंक से Crownville Survivors खोलता है और यहाँ से शुरू किए जाने वाले हमारे हर गेम में तुम्हारा रेफ़रल बन जाता है। और Basilisk में दोस्त की पहली खरीद पर तुम्हें मिलते हैं <b class="gold">+500&nbsp;🥚</b>।',
'शेयर करें','कॉपी करें','स्टोरी में डालें','यह निजी लिंक है: इसमें तुम्हारी Telegram ID है।',
'Crownville Corp का राजचिह्न','गेम · NFT · CROWN','गेम का साम्राज्य <em>Telegram पर</em>',
'TON ब्लॉकचेन पर गेम और डिजिटल सेवाओं का स्टूडियो। सब कुछ सीधे Telegram में खुलता है — कोई ऐप इंस्टॉल किए बिना, एक ही अकाउंट और वॉलेट के साथ।',
'Basilisk खेलें','सभी प्रोजेक्ट','यहाँ से शुरू करें','इकोसिस्टम','हमारे प्रोजेक्ट','हर प्रोजेक्ट Telegram में एक टैप से खुलता है। अकाउंट और वॉलेट सबके लिए एक ही हैं।','कंपनी के बारे में','एक इकोसिस्टम','TON ब्लॉकचेन पर कलेक्शन के स्मार्ट कॉन्ट्रैक्ट:',
'Crownville Corp के सभी प्रोजेक्ट एक Telegram अकाउंट और एक TON वॉलेट पर चलते हैं, और साझा CROWN टोकन गेम को आपस में जोड़ता है। हमारे कलेक्शन के NFT आपके वॉलेट में रहते हैं — उन्हें ब्लॉकचेन पर जाँचा जा सकता है और हमारे अपने मार्केट NoobGems पर बेचा जा सकता है।',
'सोशल मीडिया पर','हमारे चैनल','Crownville Corp के प्रोजेक्ट के आधिकारिक पेज।','गेम, टोकन और इकोसिस्टम की खबरें','चैनल','चैट','Ingrid और Erik','Crownville के एक जोड़े की सीरीज़','Marina Swim','एक फ़्रीडाइवर की पानी के भीतर की कहानियाँ','इकोसिस्टम का NFT मार्केट','Knopka Pauza','बच्चों के लिए प्यारे कार्टून','Telegram पर गेम और सेवाएँ · © 2026','सहायता',
'खिलाड़ी','मेहमान','{name} खोलें','यहाँ से शुरू करें','बैसिलिस्क पालो और अंडे जमा करो','हमारे प्रोजेक्ट','पार्टनर','गेम','सेवा','माइनिंग','मार्केट','जल्द',
'बैसिलिस्क पालो, कीमती अंडे जमा करो और CROWN में इनाम लो।','सीधे Telegram में खेलो','अंडे, क्रशर और मार्केट','CROWN टोकन में इनाम','साम्राज्य बनाओ और सेना का नेतृत्व करो','New Lands','खोजने के लिए ओपन वर्ल्ड','CROWN टोकन की माइनिंग','कार्ड द्वंद्व और NFT डेक','अपनों के लिए कार्ड और तोहफ़े','इकोसिस्टम का NFT मार्केट','CROWN Vidik','Telegram में AI सिनेमा: फ़िल्में और सीरीज़','Telegram टास्क, TON में इनाम के साथ',
'Crownville के सभी गेम एक ऐप में: Basilisk, Crownville, New Lands, Crown Miner, Crown Cards और अन्य। आ जाओ!','Crownville के सभी गेम एक ऐप में 👑','लिंक पाने के लिए इसे Telegram में खोलें','कॉपी हो गया','नहीं हो पाया — लिंक चुनें','तुम्हारे बुलाए हुए दोस्त: {n} 👑','पहले दोस्त को बुलाओ — वह यहाँ दिखेगा 👑','वॉलेट {addr} डिस्कनेक्ट करें?','वॉलेट डिस्कनेक्ट करें?',
'मेरे NFT','लोड हो रहा है…','अभी कोई CROWN NFT नहीं','कलेक्शन','NoobGems मार्केट','सभी दिखाएँ','NFT लोड नहीं हो सके, बाद में कोशिश करें']

L['ar'] = [
'Crownville Corp — ألعاب وخدمات على Telegram','ادعُ صديقاً','دعوة','المحفظة','محفظة TON','ربط المحفظة','إغلاق','ادعُ صديقاً','رابط واحد لجميع ألعابنا',
'يفتح صديقك Crownville Survivors عبر رابطك فيصبح محالاً من طرفك في كل لعبة من ألعابنا يشغّلها من هنا. وعند أول عملية شراء لصديقك في Basilisk تحصل على <b class="gold" dir="ltr">+500&nbsp;🥚</b>.',
'مشاركة','نسخ','نشر في القصة','الرابط شخصي: يحتوي على معرّفك في Telegram.',
'شعار Crownville Corp','ألعاب · NFT · CROWN','مملكة الألعاب <em>على&nbsp;Telegram</em>',
'استوديو ألعاب وخدمات رقمية على بلوكشين TON. كل شيء يُفتح مباشرةً داخل Telegram — دون تثبيت تطبيقات، بحساب واحد ومحفظة واحدة.',
'العب Basilisk','كل المشاريع','ابدأ من هنا','المنظومة','مشاريعنا','كل مشروع يُفتح في Telegram بلمسة واحدة. الحساب والمحفظة مشتركان.','عن الشركة','منظومة واحدة','العقود الذكية للمجموعات على بلوكشين TON:',
'تعمل جميع مشاريع Crownville Corp بحساب Telegram واحد ومحفظة TON واحدة، ويربط الرمز المشترك CROWN الألعاب بعضها ببعض. رموز NFT من مجموعاتنا محفوظة في محفظتك — يمكنك التحقق منها على البلوكشين وبيعها في سوقنا الخاص NoobGems.',
'على مواقع التواصل','قنواتنا','الصفحات الرسمية لمشاريع Crownville Corp.','الألعاب والرمز وأخبار المنظومة','القناة','الدردشة','Ingrid و Erik','مسلسل عن ثنائي من Crownville','Marina Swim','حكايات تحت الماء لغوّاصة حرة','سوق NFT الخاص بالمنظومة','Knopka Pauza','رسوم متحركة لطيفة للأطفال','ألعاب وخدمات على Telegram · © 2026','الدعم',
'لاعب','ضيف','فتح {name}','ابدأ من هنا','ربِّ البازيليسك واجمع البيض','مشاريعنا','الشركاء','لعبة','خدمة','تعدين','سوق','قريباً',
'ربِّ البازيليسك واجمع البيض الثمين واحصل على مكافآت بعملة CROWN.','العب مباشرةً في Telegram','بيض وكسّارة وسوق','مكافآت برمز CROWN','ابنِ مملكة وقُد جيشاً','New Lands','عالم مفتوح للاستكشاف','تعدين رمز CROWN','مبارزات بالبطاقات ومجموعة NFT','بطاقات تهنئة وهدايا للأحبة','سوق NFT الخاص بالمنظومة','CROWN Vidik','سينما الذكاء الاصطناعي في Telegram: أفلام ومسلسلات','مهام في Telegram بمكافآت من TON',
'كل ألعاب Crownville في تطبيق واحد: Basilisk وCrownville وNew Lands وCrown Miner وCrown Cards وغيرها. انضم إلينا!','كل ألعاب Crownville في تطبيق واحد 👑','افتح الواجهة في Telegram للحصول على رابطك','تم النسخ','تعذّر النسخ — حدّد الرابط','الأصدقاء الذين دعوتهم: {n} 👑','ادعُ أول صديق — سيظهر هنا 👑','هل تريد فصل المحفظة {addr}؟','هل تريد فصل المحفظة؟',
'رموز NFT الخاصة بي','جارٍ التحميل…','لا توجد رموز NFT من CROWN بعد','المجموعة','سوق NoobGems','عرض الكل','تعذّر تحميل رموز NFT، حاول لاحقاً']

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
bad = 0
for lang, vals in L.items():
    if len(vals) != len(KEYS):
        print('LEN', lang, len(vals), len(KEYS)); bad = 1; continue
    d = dict(zip(KEYS, vals))
    for k, ph in (('open_x', '{name}'), ('invited_n', '{n}'), ('disconnect_q', '{addr}')):
        if ph not in d[k]: print('PH', lang, k); bad = 1
    if lang != 'uk':
        for k, v in d.items():
            if re.search('[Ѐ-ӿ]', v): print('CYR', lang, k, v); bad = 1
    else:
        for k, v in d.items():
            if re.search('[ыэъёЫЭЪЁ]', v): print('RU-LETTER', lang, k, v); bad = 1
    json.dump(d, open(os.path.join(out, lang + '.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
assert all(k in KEYS for k in RU)
json.dump(RU, open(os.path.join(out, 'ru.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print('keys', len(KEYS), 'langs', len(L) + 1, 'bad', bad)
sys.exit(bad)
