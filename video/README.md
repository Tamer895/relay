# ProductExplainer — вертикальный ролик (Remotion)

Ролик 1080×1920, 30 fps, H.264. Composition ID: `ProductExplainer`.
Длительность считается из длины озвучки плюс 1 с паузы в конце.

## Команды

```bash
npm install
npm run dev             # Remotion Studio
npm run lint            # ESLint + tsc
npm run render:preview  # out/preview.mp4, половинное разрешение
npm run render          # out/ProductExplainer.mp4, финальный рендер
```

## Где что менять

| Что | Файл |
| --- | --- |
| Тексты на экране, имена, статусы, поля заявки | `src/config/content.ts` |
| Тайминги сцен и событий (привязаны к словам озвучки) | `src/config/timeline.ts` |
| Цвета, шрифт, размеры, safe zones, ключевые прямоугольники переходов | `src/config/theme.ts` |
| Пресеты анимации (easing, springs) | `src/lib/motion.ts` |
| Музыка, SFX, ducking | `src/config/sound.ts` |
| Сцены | `src/scenes/Scene01Problem.tsx` … `Scene08CTA.tsx` |

Тайминги строятся через `at('слово', номерВхождения, сдвигВКадрах)` по `src/config/transcript.json`.
Если заменить озвучку, нужно:

1. Положить новый файл в `public/audio/voiceover.mp3`.
2. Запустить `npm run transcribe`. Скрипт whisper.cpp скачает модель при первом запуске (около 1,6 ГБ) и пересоберёт `transcript.json`.
3. Проверить, что слова, на которые ссылается `timeline.ts`, остались в тексте. Если слово пропадёт, будет понятная ошибка.

Ручные исправления распознавания лежат в `scripts/build-words.mjs`.

## Props (панель Studio или `--props`)

| Prop | По умолчанию | Назначение |
| --- | --- | --- |
| `showCaptions` | `true` | Субтитры |
| `music` | `true` | Фоновая музыка |
| `sfx` | `true` | Звуковые эффекты |
| `musicVolume` | `0.5` | Громкость музыки (0.5 — как задумано) |
| `sfxVolume` | `0.5` | Громкость эффектов (0.5 — как задумано) |

Пример: `npx remotion render ProductExplainer out/no-captions.mp4 --props='{"showCaptions":false,"music":true,"sfx":true,"musicVolume":0.5,"sfxVolume":0.5}'`

## Ассеты и лицензии

Источники и лицензии музыки, SFX, шрифта и иконок перечислены в `public/audio/LICENSES.md`.

## Проверка кадров

`node scripts/stills.mjs <имя> <кадр> <кадр> …` рендерит выбранные кадры в `out/stills/<имя>/` и собирает контактный лист `out/stills/<имя>.jpg`.
