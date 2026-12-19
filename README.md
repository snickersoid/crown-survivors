# Crownville Survivors

Сайд-проект: 3D survivors-like мини-игра в Telegram Mini App.
Изолированный от основной Crownville, со своим ботом @CrownvilleSurvivorsBot и своим бэком.

## Стек

- **Движок:** PlayCanvas 2.x (top-down 3D)
- **Сборка:** Vite + TypeScript
- **Ввод:** виртуальный джойстик (nipplejs) + клавиатура WASD/стрелки
- **Бэкенд (позже):** Node.js + PostgreSQL
- **Бот (позже):** Telegraf / прямой Telegram Bot API
- **Деплой:** beta-сервер `<SERVER_IP>`, отдельный Docker-контейнер рядом с beta-Crownville

## Структура

```
.
├── client/                # PlayCanvas + Vite
│   ├── src/
│   │   ├── main.ts        # bootstrap
│   │   ├── game.ts        # сцена, цикл
│   │   ├── entities/      # игровые сущности
│   │   └── input/         # ввод (joystick, keyboard)
│   ├── index.html
│   └── package.json
├── server/                # (позже)
├── bot/                   # (позже)
└── README.md
```

## Запуск локально

```bash
cd client
npm install
npm run dev
```

Открыть http://localhost:5173

- На ПК — управление WASD или стрелками.
- На телефоне — виртуальный джойстик появится в левой нижней четверти экрана при касании.

## Что есть сейчас (этап 1)

- [x] Скаффолд проекта
- [x] Top-down камера, преследующая героя
- [x] Герой-плейсхолдер (капсула) + декоративные кубики
- [x] Движение: джойстик + клавиатура
- [x] HUD с FPS

## Что дальше

- [ ] Замена капсулы на модель из Quaternius (`Ultimate Animated Character`)
- [ ] Первый враг с AI «бежать к герою»
- [ ] Авто-атака по радиусу
- [ ] HP, смерть, рестарт
- [ ] Спавн волнами
- [ ] XP и левел-ап с выбором апгрейда
- [ ] Мета-прокачка между забегами
- [ ] Backend, бот, авторизация по Telegram initData
- [ ] Деплой на beta-сервер
