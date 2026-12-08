# VSEM PRAC · Mirage

![Mirage Utility](media/01-mirage-utility.jpg)

Тренажёр гранат и префайра на Mirage в Counter-Strike 2. В версии 2.1 — **91 раскидка**, **33** стартовых позиции и **7 маршрутов префайра**. Дым в окно со спавна атаки и раскидки в джангл с рампы A.

[Играть через Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3842955447) · [Скачать готовую карту](https://github.com/vsemvamdam/vsem-prac-mirage/releases/latest/download/vsem-prac-mirage-2.1.0.zip)

## Как играть

Подпишись на карту в Steam и запусти её из раздела «Играть → Карты из мастерской». Зажми **E + R** или напиши **!hub** в чат. В разделе **Utility Lab → Панели на карте** выстрели в название раскидки или номер спавна. В Learn можно посмотреть демонстрацию и повторить бросок с подсказкой. В Test ориентир скрыт. Нажми **R** с гранатой в руках, чтобы попробовать ещё раз. [Режимы и управление](docs/world-panels.ru.md)

## Запуск ZIP из GitHub

Распакуй архив релиза, сохранив оба файла VPK рядом. В локальной консоли CS2 выполни команды ниже, подставив полный путь к распакованному файлу. В архив входят учебные ресурсы VSEM. Геометрию de_mirage загружает установленная игра.

```text
game_type 3
game_mode 0
map de_mirage customgamemode="C:/CS2Maps/mirage.vpk"
```

## Сборка из исходников

Для сборки VPK под Windows нужны Node.js, Python 3.11+ и Counter-Strike 2 Workshop Tools. Первая команда собирает игровой JavaScript и интерфейс в `dist/mirage`. Вторая собирает весь аддон в новый каталог `out`.

```powershell
node build.mjs mirage
python build.py --sdk "D:/SteamLibrary/steamapps/common/Counter-Strike Global Offensive" --out out
```

Каталог раскидок и маршрутов лежит в `data/`, результаты проверки бросков и позиции — в `hub-data/`. Скрипты режимов находятся в `modules/`, интерфейс — в `ui/`, исходники для Hammer — в `hammer/` и `rooms/`. В релизе выложены VPK из версии Workshop 2.1 и SHA-256 для проверки загрузки. Локальная перекомпиляция может изменить служебные метки Source 2.

## English

Practise 91 grenade lineups and 7 prefire routes on Mirage. Subscribe on Steam Workshop and launch the map from the Workshop Maps tab. Open **Utility Lab → World Panels** and shoot a button to choose a lineup or spawn. **E + R** or **!hub** opens the menu. Press **Reload** with a grenade equipped to retry.

## Авторы и материалы

VSEM PRAC — учебный аддон для Counter-Strike 2. Данные раскидок подготовлены с использованием CS2-annotations (Rene Rebsdorf), маршруты — OpenPrefirePrac (lengran и участники). Условия MIT и уведомления об авторстве включены в [licenses](licenses). Источники дополнительных бросков указаны в данных карты. Игровые кадры сняты в CS2. Для логотипа использован ImageGen, в подготовке сборки участвовал Codex.
