// Copyright (c) 2026 SIAMANG contributors. SPDX-License-Identifier: MIT
// Mobile and installable web version (iPhone / Android) texts in all 7 languages. They are merged into each language in i18n/index.
import type { AppLocale } from "@/i18n";

type MobileStrings = {
    mobile: {
        downloadsPath: string;
        moveClipLeft: string;
        moveClipRight: string;
        canvasHint: string;
        timeline: { addFiles: string; step2: string; step3: string; dropHint: string };
        tray: { hint: string; save: string; dismiss: string };
        install: {
            tab: string;
            title: string;
            intro: string;
            version: string;
            installed: string;
            installButton: string;
            iosTitle: string;
            ios1: string;
            ios2: string;
            ios3: string;
            androidTitle: string;
            android1: string;
            android2: string;
            apkButton: string;
            apkHint: string;
            dataTitle: string;
            dataBody: string;
        };
    };
    social: { error: { web_unavailable: string } };
};

export const MOBILE_STRINGS: Record<AppLocale, MobileStrings> = {
    "es-ES": {
        mobile: {
            downloadsPath: "Descargas/{{name}}",
            moveClipLeft: "Mover el clip a la izquierda",
            moveClipRight: "Mover el clip a la derecha",
            canvasHint: "Un dedo mueve el lienzo · pellizca para hacer zoom · toca dos veces el fondo para añadir un nodo · mantén pulsado un nodo para más opciones",
            timeline: {
                addFiles: "Añadir archivos",
                step2: "Aquí, toca un plano para recortarlo, usa las flechas para cambiarlo de orden y elige la transición entre planos.",
                step3: "Pulsa «Exportar»: en el iPhone se abre Compartir para guardarlo en Fotos o en Archivos; en Android se guarda en Descargas.",
                dropHint: "También puedes añadir vídeos, imágenes o audio de tu móvil con «Añadir archivos».",
            },
            tray: { hint: "Archivo listo. Toca «Guardar» para guardarlo en Fotos o en Archivos.", save: "Guardar", dismiss: "Descartar" },
            install: {
                tab: "App",
                title: "SIAMANG en tu móvil",
                intro: "Instala SIAMANG como app: se abre a pantalla completa, funciona sin el ordenador y se actualiza sola cuando hay una versión nueva.",
                version: "Versión {{version}}",
                installed: "Estás usando la app instalada.",
                installButton: "Instalar la app",
                iosTitle: "iPhone y iPad",
                ios1: "Abre esta página en Safari.",
                ios2: "Toca el botón Compartir",
                ios3: "Elige «Añadir a pantalla de inicio»",
                androidTitle: "Android",
                android1: "Abre esta página en Chrome y toca «Instalar app» (o ⋮ → «Instalar app»).",
                android2: "También puedes instalar el APK de SIAMANG.",
                apkButton: "Descargar el APK",
                apkHint: "Android te pedirá permitir apps de esta fuente.",
                dataTitle: "Tus lienzos y tus claves",
                dataBody:
                    "Todo se guarda en este dispositivo (lienzos, montajes, ajustes y claves de los proveedores). Para usar tus proveedores del ordenador: en el ordenador, Ajustes → «Exportar ajustes»; aquí, Ajustes → «Importar ajustes» y elige ese archivo.",
            },
        },
        social: { error: { web_unavailable: "Traer vídeos por enlace solo funciona en la app de ordenador. En el móvil, descarga el vídeo y súbelo como archivo." } },
    },
    "en-US": {
        mobile: {
            downloadsPath: "Downloads/{{name}}",
            moveClipLeft: "Move clip left",
            moveClipRight: "Move clip right",
            canvasHint: "One finger moves the canvas · pinch to zoom · double-tap the background to add a node · long-press a node for more options",
            timeline: {
                addFiles: "Add files",
                step2: "Here, tap a shot to trim it, use the arrows to reorder it and pick the transition between shots.",
                step3: "Tap “Export”: on iPhone the Share sheet opens so you can save it to Photos or Files; on Android it goes to Downloads.",
                dropHint: "You can also add videos, images or audio from your phone with “Add files”.",
            },
            tray: { hint: "File ready. Tap “Save” to keep it in Photos or Files.", save: "Save", dismiss: "Dismiss" },
            install: {
                tab: "App",
                title: "SIAMANG on your phone",
                intro: "Install SIAMANG as an app: it opens full screen, works without your computer and updates itself when a new version is out.",
                version: "Version {{version}}",
                installed: "You are using the installed app.",
                installButton: "Install the app",
                iosTitle: "iPhone and iPad",
                ios1: "Open this page in Safari.",
                ios2: "Tap the Share button",
                ios3: "Choose “Add to Home Screen”",
                androidTitle: "Android",
                android1: "Open this page in Chrome and tap “Install app” (or ⋮ → “Install app”).",
                android2: "You can also install the SIAMANG APK.",
                apkButton: "Download the APK",
                apkHint: "Android will ask you to allow apps from this source.",
                dataTitle: "Your canvases and keys",
                dataBody: "Everything is stored on this device (canvases, edits, settings and provider keys). To use your computer's providers: on the computer, Settings → “Export settings”; here, Settings → “Import settings” and pick that file.",
            },
        },
        social: { error: { web_unavailable: "Fetching videos from a link only works in the desktop app. On your phone, download the video and upload it as a file." } },
    },
    "fr-FR": {
        mobile: {
            downloadsPath: "Téléchargements/{{name}}",
            moveClipLeft: "Déplacer le clip à gauche",
            moveClipRight: "Déplacer le clip à droite",
            canvasHint: "Un doigt déplace le canevas · pincez pour zoomer · touchez deux fois le fond pour ajouter un nœud · appui long sur un nœud pour plus d’options",
            timeline: {
                addFiles: "Ajouter des fichiers",
                step2: "Ici, touchez un plan pour le couper, utilisez les flèches pour le déplacer et choisissez la transition entre les plans.",
                step3: "Touchez « Exporter » : sur iPhone, Partager s’ouvre pour l’enregistrer dans Photos ou Fichiers ; sur Android, il va dans Téléchargements.",
                dropHint: "Vous pouvez aussi ajouter des vidéos, images ou sons de votre téléphone avec « Ajouter des fichiers ».",
            },
            tray: { hint: "Fichier prêt. Touchez « Enregistrer » pour le garder dans Photos ou Fichiers.", save: "Enregistrer", dismiss: "Ignorer" },
            install: {
                tab: "App",
                title: "SIAMANG sur votre téléphone",
                intro: "Installez SIAMANG comme une app : elle s’ouvre en plein écran, fonctionne sans ordinateur et se met à jour toute seule.",
                version: "Version {{version}}",
                installed: "Vous utilisez l’app installée.",
                installButton: "Installer l’app",
                iosTitle: "iPhone et iPad",
                ios1: "Ouvrez cette page dans Safari.",
                ios2: "Touchez le bouton Partager",
                ios3: "Choisissez « Sur l’écran d’accueil »",
                androidTitle: "Android",
                android1: "Ouvrez cette page dans Chrome et touchez « Installer l’app » (ou ⋮ → « Installer l’app »).",
                android2: "Vous pouvez aussi installer l’APK de SIAMANG.",
                apkButton: "Télécharger l’APK",
                apkHint: "Android vous demandera d’autoriser les apps de cette source.",
                dataTitle: "Vos canevas et vos clés",
                dataBody:
                    "Tout est enregistré sur cet appareil (canevas, montages, réglages et clés des fournisseurs). Pour utiliser les fournisseurs de l’ordinateur : sur l’ordinateur, Réglages → « Exporter les réglages » ; ici, Réglages → « Importer les réglages » et choisissez ce fichier.",
            },
        },
        social: { error: { web_unavailable: "Récupérer une vidéo par lien ne fonctionne que dans l’app pour ordinateur. Sur le téléphone, téléchargez la vidéo puis importez-la comme fichier." } },
    },
    "de-DE": {
        mobile: {
            downloadsPath: "Downloads/{{name}}",
            moveClipLeft: "Clip nach links verschieben",
            moveClipRight: "Clip nach rechts verschieben",
            canvasHint: "Ein Finger verschiebt die Leinwand · zum Zoomen zusammenziehen · zweimal auf den Hintergrund tippen, um einen Knoten hinzuzufügen · Knoten lange drücken für mehr Optionen",
            timeline: {
                addFiles: "Dateien hinzufügen",
                step2: "Tippe hier auf eine Einstellung, um sie zu kürzen, verschiebe sie mit den Pfeilen und wähle den Übergang zwischen den Einstellungen.",
                step3: "Tippe auf „Exportieren“: Auf dem iPhone öffnet sich „Teilen“ zum Sichern in Fotos oder Dateien; auf Android landet es in „Downloads“.",
                dropHint: "Du kannst auch Videos, Bilder oder Audio vom Handy mit „Dateien hinzufügen“ einfügen.",
            },
            tray: { hint: "Datei bereit. Tippe auf „Sichern“, um sie in Fotos oder Dateien zu speichern.", save: "Sichern", dismiss: "Verwerfen" },
            install: {
                tab: "App",
                title: "SIAMANG auf dem Handy",
                intro: "Installiere SIAMANG als App: Sie öffnet sich im Vollbild, funktioniert ohne Computer und aktualisiert sich selbst.",
                version: "Version {{version}}",
                installed: "Du verwendest die installierte App.",
                installButton: "App installieren",
                iosTitle: "iPhone und iPad",
                ios1: "Öffne diese Seite in Safari.",
                ios2: "Tippe auf „Teilen“",
                ios3: "Wähle „Zum Home-Bildschirm“",
                androidTitle: "Android",
                android1: "Öffne diese Seite in Chrome und tippe auf „App installieren“ (oder ⋮ → „App installieren“).",
                android2: "Du kannst auch die SIAMANG-APK installieren.",
                apkButton: "APK herunterladen",
                apkHint: "Android fragt, ob Apps aus dieser Quelle erlaubt werden sollen.",
                dataTitle: "Deine Leinwände und Schlüssel",
                dataBody:
                    "Alles wird auf diesem Gerät gespeichert (Leinwände, Schnitte, Einstellungen und Anbieter-Schlüssel). Um die Anbieter vom Computer zu nutzen: am Computer Einstellungen → „Einstellungen exportieren“; hier Einstellungen → „Einstellungen importieren“ und die Datei wählen.",
            },
        },
        social: { error: { web_unavailable: "Videos per Link holen geht nur in der Desktop-App. Lade das Video auf dem Handy herunter und lade es als Datei hoch." } },
    },
    "it-IT": {
        mobile: {
            downloadsPath: "Download/{{name}}",
            moveClipLeft: "Sposta il clip a sinistra",
            moveClipRight: "Sposta il clip a destra",
            canvasHint: "Un dito sposta la tela · pizzica per lo zoom · tocca due volte lo sfondo per aggiungere un nodo · tieni premuto un nodo per altre opzioni",
            timeline: {
                addFiles: "Aggiungi file",
                step2: "Qui tocca un’inquadratura per tagliarla, usa le frecce per spostarla e scegli la transizione tra le inquadrature.",
                step3: "Tocca «Esporta»: su iPhone si apre Condividi per salvarlo in Foto o File; su Android finisce in Download.",
                dropHint: "Puoi anche aggiungere video, immagini o audio dal telefono con «Aggiungi file».",
            },
            tray: { hint: "File pronto. Tocca «Salva» per tenerlo in Foto o File.", save: "Salva", dismiss: "Ignora" },
            install: {
                tab: "App",
                title: "SIAMANG sul telefono",
                intro: "Installa SIAMANG come app: si apre a schermo intero, funziona senza computer e si aggiorna da sola.",
                version: "Versione {{version}}",
                installed: "Stai usando l’app installata.",
                installButton: "Installa l’app",
                iosTitle: "iPhone e iPad",
                ios1: "Apri questa pagina in Safari.",
                ios2: "Tocca il pulsante Condividi",
                ios3: "Scegli «Aggiungi alla schermata Home»",
                androidTitle: "Android",
                android1: "Apri questa pagina in Chrome e tocca «Installa app» (o ⋮ → «Installa app»).",
                android2: "Puoi anche installare l’APK di SIAMANG.",
                apkButton: "Scarica l’APK",
                apkHint: "Android ti chiederà di consentire le app da questa fonte.",
                dataTitle: "Le tue tele e le tue chiavi",
                dataBody:
                    "Tutto resta su questo dispositivo (tele, montaggi, impostazioni e chiavi dei provider). Per usare i provider del computer: sul computer, Impostazioni → «Esporta impostazioni»; qui, Impostazioni → «Importa impostazioni» e scegli quel file.",
            },
        },
        social: { error: { web_unavailable: "Prendere i video da un link funziona solo nell’app per computer. Sul telefono scarica il video e caricalo come file." } },
    },
    "ru-RU": {
        mobile: {
            downloadsPath: "Загрузки/{{name}}",
            moveClipLeft: "Сдвинуть клип влево",
            moveClipRight: "Сдвинуть клип вправо",
            canvasHint: "Один палец двигает холст · сведите пальцы для масштаба · дважды коснитесь фона, чтобы добавить узел · удерживайте узел для других действий",
            timeline: {
                addFiles: "Добавить файлы",
                step2: "Здесь коснитесь плана, чтобы обрезать его, меняйте порядок стрелками и выбирайте переход между планами.",
                step3: "Нажмите «Экспорт»: на iPhone откроется «Поделиться», чтобы сохранить в Фото или Файлы; на Android файл попадёт в «Загрузки».",
                dropHint: "Можно также добавить видео, изображения или звук с телефона кнопкой «Добавить файлы».",
            },
            tray: { hint: "Файл готов. Нажмите «Сохранить», чтобы сохранить его в Фото или Файлы.", save: "Сохранить", dismiss: "Скрыть" },
            install: {
                tab: "Приложение",
                title: "SIAMANG на телефоне",
                intro: "Установите SIAMANG как приложение: оно открывается на весь экран, работает без компьютера и обновляется само.",
                version: "Версия {{version}}",
                installed: "Вы используете установленное приложение.",
                installButton: "Установить приложение",
                iosTitle: "iPhone и iPad",
                ios1: "Откройте эту страницу в Safari.",
                ios2: "Нажмите кнопку «Поделиться»",
                ios3: "Выберите «На экран „Домой“»",
                androidTitle: "Android",
                android1: "Откройте эту страницу в Chrome и нажмите «Установить приложение» (или ⋮ → «Установить приложение»).",
                android2: "Можно также установить APK SIAMANG.",
                apkButton: "Скачать APK",
                apkHint: "Android попросит разрешить приложения из этого источника.",
                dataTitle: "Ваши холсты и ключи",
                dataBody:
                    "Всё хранится на этом устройстве (холсты, монтаж, настройки и ключи провайдеров). Чтобы использовать провайдеров с компьютера: на компьютере «Настройки» → «Экспорт настроек»; здесь «Настройки» → «Импорт настроек» и выберите этот файл.",
            },
        },
        social: { error: { web_unavailable: "Загрузка видео по ссылке работает только в приложении для компьютера. На телефоне скачайте видео и загрузите его как файл." } },
    },
    "zh-CN": {
        mobile: {
            downloadsPath: "下载/{{name}}",
            moveClipLeft: "将片段左移",
            moveClipRight: "将片段右移",
            canvasHint: "单指移动画布 · 双指捏合缩放 · 双击空白处添加节点 · 长按节点查看更多操作",
            timeline: {
                addFiles: "添加文件",
                step2: "在这里点按镜头即可裁剪，用箭头调整顺序，并选择镜头之间的转场。",
                step3: "点按“导出”：在 iPhone 上会打开“分享”，可存到“照片”或“文件”；在 Android 上会保存到“下载”。",
                dropHint: "也可以用“添加文件”从手机添加视频、图片或音频。",
            },
            tray: { hint: "文件已就绪。点按“保存”可存到“照片”或“文件”。", save: "保存", dismiss: "忽略" },
            install: {
                tab: "应用",
                title: "在手机上使用 SIAMANG",
                intro: "将 SIAMANG 安装为应用：全屏打开，无需电脑即可使用，并会自动更新。",
                version: "版本 {{version}}",
                installed: "你正在使用已安装的应用。",
                installButton: "安装应用",
                iosTitle: "iPhone 和 iPad",
                ios1: "用 Safari 打开此页面。",
                ios2: "点按“分享”按钮",
                ios3: "选择“添加到主屏幕”",
                androidTitle: "Android",
                android1: "用 Chrome 打开此页面并点按“安装应用”（或 ⋮ →“安装应用”）。",
                android2: "也可以安装 SIAMANG 的 APK。",
                apkButton: "下载 APK",
                apkHint: "Android 会请你允许安装来自此来源的应用。",
                dataTitle: "你的画布和密钥",
                dataBody: "所有内容都保存在此设备上（画布、剪辑、设置和服务商密钥）。要使用电脑上的服务商：在电脑上打开 设置 →“导出设置”；在这里打开 设置 →“导入设置”并选择该文件。",
            },
        },
        social: { error: { web_unavailable: "通过链接获取视频仅在电脑版应用中可用。在手机上请先下载视频，再作为文件上传。" } },
    },
};

/** Deep merge: adds texts to a language without overwriting the rest. */
export function mergeStrings<T extends Record<string, unknown>>(base: T, extra: Record<string, unknown>): T {
    const merge = (target: Record<string, unknown>, more: Record<string, unknown>): Record<string, unknown> => {
        const out: Record<string, unknown> = { ...target };
        for (const [key, value] of Object.entries(more)) {
            const current = out[key];
            out[key] = value && typeof value === "object" && current && typeof current === "object" ? merge(current as Record<string, unknown>, value as Record<string, unknown>) : value;
        }
        return out;
    };
    return merge(base, extra) as T;
}

/** Mobile texts merged with a language. */
export function withMobileStrings<T extends Record<string, unknown>>(base: T, locale: AppLocale): T {
    return mergeStrings(base, MOBILE_STRINGS[locale] as unknown as Record<string, unknown>);
}
