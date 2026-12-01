// palette.js — единый источник палитр акцента для всего расширения.
//
// Раньше палитры были размазаны по 4 файлам (shellThemeManager.js,
// gtkButtonsManager.js, prefs.js, system-prefs.js) с расходящимися значениями,
// из-за чего цвета разных элементов не совпадали. Теперь всё в одном месте.

// Имена акцентов (совпадают с org.gnome.desktop.interface accent-color).
export const ACCENT_NAMES = [
    'blue', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'slate',
];

// Идентификационный цвет акцента для пикеров/свотчей (совпадает с libadwaita).
export const ACCENT_SWATCH = {
    blue: '#3584e4', teal: '#2190a4', green: '#3a944a', yellow: '#c88800',
    orange: '#ed5b00', red: '#e62d42', pink: '#d56199', purple: '#9141ac', slate: '#6f8396',
};

// Градиенты для Shell-темы (более «стеклянные», светлый верх, тёмный низ).
export const ACCENT_GRADIENTS = {
    blue:   {start: '#8fd0ff', end: '#286ec2', border: '#1f599e'},
    teal:   {start: '#7ae8df', end: '#1a7d75', border: '#13615b'},
    green:  {start: '#8cf092', end: '#24852b', border: '#1b6620'},
    yellow: {start: '#ffe680', end: '#bd820b', border: '#946406'},
    orange: {start: '#ffba7d', end: '#c2530e', border: '#963e08'},
    red:    {start: '#ff9494', end: '#bd2424', border: '#911919'},
    pink:   {start: '#fca2d2', end: '#b52b74', border: '#8a1d57'},
    purple: {start: '#c9a6ff', end: '#6432ab', border: '#4a2282'},
    slate:  {start: '#b2c4d9', end: '#48596e', border: '#354252'},
};

// Палитры для GTK-приложений (более плоские) + мягкая заливка для чекбоксов.
export const ACCENT_PALETTES = {
    blue:   {start: '#2b98f0', end: '#0b75d6', border: '#0958a8', soft: 'rgba(11, 117, 214, 0.22)'},
    teal:   {start: '#4ab3c6', end: '#2190a4', border: '#156776', soft: 'rgba(33, 144, 164, 0.22)'},
    green:  {start: '#57b869', end: '#3a944a', border: '#266932', soft: 'rgba(58, 148, 74, 0.22)'},
    yellow: {start: '#e5a50a', end: '#c88800', border: '#8f6000', soft: 'rgba(200, 136, 0, 0.24)'},
    orange: {start: '#ff7800', end: '#ed5b00', border: '#a83f00', soft: 'rgba(237, 91, 0, 0.22)'},
    red:    {start: '#f66151', end: '#e62d42', border: '#a31c2b', soft: 'rgba(230, 45, 66, 0.22)'},
    pink:   {start: '#e683b4', end: '#d56199', border: '#993d6a', soft: 'rgba(213, 97, 153, 0.22)'},
    purple: {start: '#b066c9', end: '#9141ac', border: '#662b7a', soft: 'rgba(145, 65, 172, 0.22)'},
    slate:  {start: '#8fa1b3', end: '#6f8396', border: '#4b5b6b', soft: 'rgba(111, 131, 150, 0.22)'},
};

// '#rrggbb' → [r, g, b] в диапазоне 0..1.
export function hexToRgb(hex) {
    const h = hex.replace('#', '');
    return [
        parseInt(h.slice(0, 2), 16) / 255,
        parseInt(h.slice(2, 4), 16) / 255,
        parseInt(h.slice(4, 6), 16) / 255,
    ];
}

// Палитра GTK-акцента в форме чисел 0..1 (для рисования чекбоксов/радио).
export function gtkPaletteRgb(name) {
    const pal = ACCENT_PALETTES[name] || ACCENT_PALETTES.blue;
    return {
        start: hexToRgb(pal.start),
        end: hexToRgb(pal.end),
        border: hexToRgb(pal.border),
    };
}
