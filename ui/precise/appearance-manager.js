// src/ui/appearance-manager.js — מנהל הגדרות מראה ועיצוב הממשק (אופליין מלא, ללא תלויות, אפס הפעלת מנוע)
// **D-186 (04.12 — פירוק השורה העליונה):** אפשרות headerLayout נמחקה (אין בר
// עליון); הלוגו חי בשורת הכרטיסיות, ⚡ בשורה המרחפת של התצוגה, הצ'יפים
// בשורה דקה בתחתיתה. כפתור «מראה» הומר לכרטיסייה לצד שלוש הכרטיסיות.
// **D-189 (04.12):** panelForm קיבל ערך רביעי — rail (טור סמלים בצד ימין
// של לוח ההגדרות) — והוא ברירת המחדל על כל 7 הסטים (האקורדיון נשאר
// אפשרות במגירה בלבד); 15 סמלי SVG חדשים לקבוצות ההגדרות.
'use strict';

const i18n = require('./i18n'); // **D-193:** תרגום ממשק
/**
 * מודול עצמאי לניהול 35 אפשרויות עיצוב ומראה הממשק בזמן אמת דרך תכונות data-ui-*
 * על אלמנט השורש (.app). השינויים חזותיים בלבד (CSS), נשמרים ב-localStorage
 * בלבד ואינם נוגעים בהגדרות העימוד או במנוע (תאימות מלאה לכלל F-06).
 * 2026-12-03 (D-185): 7 סטים מוכנים + יצירת "הסטים שלי" (סטים אישיים
 * שמורים בדפדפן, החלה/מחיקה) + 3 אפשרויות חדשות: panelForm (אקורדיון /
 * כרטיסיות / חלון צף — צורת לוח ההגדרות), fieldCols (טור/שניים לשורות
 * ההגדרה), testingFlow (מדורים/כרטיסים בלוח הבדיקה). ייצוא/ייבוא JSON v2
 * כולל את הסטים האישיים.
 * DOM-agnostic: מקבל doc כפרמטר ופועל גם בסביבת בדיקות Node.
 */

const APPEARANCE_STORAGE_KEY = 'imudify-ui-appearance-v1';
const CUSTOM_SETS_STORAGE_KEY = 'imudify-ui-custom-sets-v1';
const CUSTOM_SETS_MAX = 24;

const DEFAULT_APPEARANCE = {
  // 1. שפה חזותית, אווירה ופלטת צבעים
  vibe: 'editorial',          // editorial | linear | indesign | hybrid
  brand: 'full',              // full | restrained | cool
  mode: 'light',              // light | dark
  surface: 'layered',         // flat | layered | elevated
  radius: 'balanced',         // sharp | balanced | soft
  // 2. טיפוגרפיה, אייקונים וצפיפות
  uiFont: 'assistant',        // assistant | heebo | rubik | noto | mixed
  editorFont: 'frank',        // frank | david | sans
  density: 'balanced',        // compact | balanced | spacious
  icons: 'thin',              // thin | medium | duotone
  // 3. לוגו, ⚡ ופס המצב (**D-186:** headerLayout נמחק — הבר העליון פורק;
  // הלוגו חי בשורת הכרטיסיות, ⚡ בשורה המרחפת, הצ'יפים בתחתית התצוגה)
  logoStyle: 'compact',       // full | compact | icon-text
  boltStyle: 'brand-gold',    // brand-gold | quiet-wake | hero-cta
  chipStyle: 'minimal',       // minimal | badges | ide
  // 4. מבנה המסך, לשוניות ומפריד
  tabsStyle: 'folder',        // underline | segmented | folder
  tabIcons: 'show',           // show | hide
  resizerStyle: 'handle',     // subtle | handle
  splitContrast: 'dark-preview', // dark-preview | soft-both
  // 5. לשונית העורך
  editorFrame: 'card',        // card | edge
  editorToolbar: 'slim',      // slim | card
  breakBadges: 'subtle',      // subtle | bold
  // 6. פאנל ההגדרות
  settingsStyle: 'cards',     // cards | inspector
  stickySearch: 'on',         // on | off
  checkboxStyle: 'toggle',    // toggle | square
  fieldLayout: 'inline',      // inline | stacked
  resetBtnStyle: 'muted',     // muted | hover | framed
  imudPickerStyle: 'featured', // featured | compact
  subpanelsStyle: 'distinct', // distinct | unified
  // 6ג. צורת לוח ההגדרות וטורי השורות (D-185)
  panelForm: 'rail',         // rail | accordion | tabs | window (**D-189:** טור סמלים — ברירת המחדל מ-04.12, במקום אקורדיון)
  fieldCols: 'one',          // one | two
  // 7. תצוגה מקדימה ועורך תיבות שער
  previewBarStyle: 'grouped', // grouped | floating-zoom | clean-row
  canvasBg: 'studio-gray',    // studio-gray | warm-dots | navy-lightbox | soft-light
  pageShadow: 'realistic',    // realistic | minimal
  placeholderStyle: 'shimmer', // shimmer | quiet
  highlightStyle: 'pulse',    // pulse | sharp
  shaarEditorStyle: 'cad',    // cad | brand-gold
  // 8. לשונית הבדיקה והמלצות
  tableStyle: 'airy',         // airy | dense-zebra
  severityStyle: 'pastel',    // pastel | dot | solid
  diffLayout: 'side-by-side', // side-by-side | stacked
  testingFlow: 'stack',       // stack | cards (D-185 — פריסת לוח הבדיקה)
  // 9. אנימציות
  motion: 'snappy'            // snappy | smooth | minimal
};

const ATTR_MAP = {
  vibe: 'data-ui-vibe',
  brand: 'data-ui-brand',
  mode: 'data-ui-mode',
  surface: 'data-ui-surface',
  radius: 'data-ui-radius',
  uiFont: 'data-ui-font',
  editorFont: 'data-ui-editor-font',
  density: 'data-ui-density',
  icons: 'data-ui-icons',
  logoStyle: 'data-ui-logo',
  boltStyle: 'data-ui-bolt',
  chipStyle: 'data-ui-chips',
  tabsStyle: 'data-ui-tabs',
  tabIcons: 'data-ui-tab-icons',
  resizerStyle: 'data-ui-resizer',
  splitContrast: 'data-ui-split-contrast',
  editorFrame: 'data-ui-editor-frame',
  editorToolbar: 'data-ui-editor-toolbar',
  breakBadges: 'data-ui-break-badges',
  settingsStyle: 'data-ui-settings-style',
  stickySearch: 'data-ui-sticky-search',
  checkboxStyle: 'data-ui-checkbox',
  fieldLayout: 'data-ui-field-layout',
  resetBtnStyle: 'data-ui-reset-btn',
  imudPickerStyle: 'data-ui-imud-picker',
  subpanelsStyle: 'data-ui-subpanels',
  panelForm: 'data-ui-panel-form',
  fieldCols: 'data-ui-field-cols',
  testingFlow: 'data-ui-testing-flow',
  previewBarStyle: 'data-ui-preview-bar',
  canvasBg: 'data-ui-canvas-bg',
  pageShadow: 'data-ui-page-shadow',
  placeholderStyle: 'data-ui-placeholder',
  highlightStyle: 'data-ui-highlight',
  shaarEditorStyle: 'data-ui-shaar-editor',
  tableStyle: 'data-ui-table',
  severityStyle: 'data-ui-severity',
  diffLayout: 'data-ui-diff',
  motion: 'data-ui-motion'
};

const APPEARANCE_PRESETS = [
  {
    id: 'editorial-warm',
    label: 'הוצאה תורנית',
    desc: 'שמנת, כחול-דיו וזהב בהרמוניה עם הלוגו',
    swatch: ['#FAF8F3', '#1B2A41', '#C5A467'],
    values: { ...DEFAULT_APPEARANCE }
  },
  {
    id: 'studio-clean',
    label: 'סטודיו הייטקי',
    desc: 'נקי, חד, מונוכרומטי עם הדגשת מותג ממוקדת',
    swatch: ['#FFFFFF', '#1B2A41', '#E2E8F0'],
    values: {
      ...DEFAULT_APPEARANCE,
      vibe: 'linear', brand: 'restrained', mode: 'light', surface: 'flat', radius: 'balanced',
      uiFont: 'heebo', tabsStyle: 'segmented', chipStyle: 'minimal', settingsStyle: 'inspector',
      previewBarStyle: 'floating-zoom', canvasBg: 'soft-light', splitContrast: 'soft-both',
      resetBtnStyle: 'hover', pageShadow: 'minimal'
    }
  },
  {
    id: 'print-pro',
    label: 'תחנת דפוס',
    desc: 'קומפקטי, ניטרלי ותכליתי לעבודה ממושכת',
    swatch: ['#F1F3F5', '#2B3A4E', '#64748B'],
    values: {
      ...DEFAULT_APPEARANCE,
      vibe: 'indesign', brand: 'cool', mode: 'light', surface: 'flat', radius: 'sharp',
      uiFont: 'assistant', density: 'compact', chipStyle: 'ide',
      tabsStyle: 'underline', settingsStyle: 'inspector', checkboxStyle: 'square',
      tableStyle: 'dense-zebra', canvasBg: 'studio-gray', motion: 'minimal'
    }
  },
  {
    id: 'dark-lightbox',
    label: 'שולחן אור כהה',
    desc: 'ממשק נייבי-פחם שמבליט את עמודי הספר הלבנים',
    swatch: ['#0F172A', '#1E293B', '#D4B373'],
    values: {
      ...DEFAULT_APPEARANCE,
      vibe: 'editorial', brand: 'full', mode: 'dark', surface: 'layered', radius: 'balanced',
      uiFont: 'assistant', boltStyle: 'brand-gold', canvasBg: 'navy-lightbox',
      splitContrast: 'dark-preview', shaarEditorStyle: 'brand-gold'
    }
  },
  {
    id: 'tabwork-studio',
    label: 'כרטיסיות עבודה',
    desc: 'לוח ההגדרות בטור סמלים + שורות בשני טורים',
    swatch: ['#F6F7FB', '#1B2A41', '#4C6EF5'],
    values: {
      ...DEFAULT_APPEARANCE,
      vibe: 'linear', brand: 'restrained', mode: 'light', surface: 'flat', radius: 'balanced',
      uiFont: 'heebo', density: 'balanced', tabsStyle: 'segmented',
      chipStyle: 'minimal', settingsStyle: 'cards', panelForm: 'rail', fieldCols: 'two',
      fieldLayout: 'inline', previewBarStyle: 'clean-row', canvasBg: 'soft-light',
      splitContrast: 'soft-both', pageShadow: 'minimal', resetBtnStyle: 'hover',
      testingFlow: 'cards', motion: 'snappy'
    }
  },
  {
    id: 'floating-focus',
    label: 'חלון ממוקד',
    desc: 'ממוקד ורך — ההגדרות בטור סמלים, שטח כתיבה מורחב',
    swatch: ['#F2EFE9', '#2E2A24', '#8A6D2F'],
    values: {
      ...DEFAULT_APPEARANCE,
      vibe: 'hybrid', brand: 'full', mode: 'light', surface: 'layered', radius: 'soft',
      uiFont: 'assistant', density: 'balanced', panelForm: 'rail', fieldLayout: 'stacked',
      fieldCols: 'one', editorFrame: 'edge', resizerStyle: 'subtle', tabsStyle: 'folder',
      canvasBg: 'warm-dots', pageShadow: 'realistic', placeholderStyle: 'quiet',
      breakBadges: 'bold', motion: 'smooth'
    }
  },
  {
    id: 'reading-room',
    label: 'חדר קריאה',
    desc: 'חם, מרווח ורך — לקריאה והגהה ארוכות (Rubik)',
    swatch: ['#F8F3E7', '#4A3B28', '#B8860B'],
    values: {
      ...DEFAULT_APPEARANCE,
      vibe: 'editorial', brand: 'full', mode: 'light', surface: 'layered', radius: 'soft',
      uiFont: 'rubik', density: 'spacious', tabsStyle: 'underline',
      settingsStyle: 'cards', panelForm: 'rail', fieldLayout: 'stacked', fieldCols: 'one',
      checkboxStyle: 'toggle', subpanelsStyle: 'distinct', previewBarStyle: 'clean-row',
      canvasBg: 'warm-dots', pageShadow: 'realistic', placeholderStyle: 'quiet',
      highlightStyle: 'pulse', tableStyle: 'airy', severityStyle: 'pastel',
      diffLayout: 'stacked', motion: 'smooth'
    }
  }
];

const SCHEMA_SECTIONS = [
  {
    id: 'palette',
    title: '1. שפה חזותית, אווירה וצבעים',
    open: true,
    controls: [
      { key: 'vibe', label: '1. אופי כללי', type: 'select', options: [
        ['editorial', 'הוצאה תורנית מודרנית (חמים)'],
        ['linear', 'סטודיו הייטקי מדויק (נקי)'],
        ['indesign', 'תחנת עבודה לדפוס (ניטרלי)'],
        ['hybrid', 'שילוב (בר מותג חמים + פאנלים נקיים)']
      ]},
      { key: 'brand', label: '2. חיבור לצבעי הלוגו', type: 'segmented', options: [
        ['full', 'מלא והרמוני'],
        ['restrained', 'מאופק'],
        ['cool', 'קר-מודרני']
      ]},
      { key: 'mode', label: '3. מצב תאורה', type: 'segmented', options: [
        ['light', 'בהיר'],
        ['dark', 'כהה']
      ]},
      { key: 'surface', label: '4. סגנון משטחים ועומק', type: 'segmented', options: [
        ['flat', 'שטוח וחד'],
        ['layered', 'שכבות רכות'],
        ['elevated', 'כרטיסים בולטים']
      ]},
      { key: 'radius', label: '5. עיגול פינות', type: 'segmented', options: [
        ['sharp', 'חד (3px)'],
        ['balanced', 'מאוזן (7px)'],
        ['soft', 'רך (11px)']
      ]}
    ]
  },
  {
    id: 'typography',
    title: '2. טיפוגרפיה, אייקונים וצפיפות',
    controls: [
      { key: 'uiFont', label: '6. גופן ממשק (מקומי)', type: 'select', options: [
        ['assistant', 'Assistant — נקי וחסכוני'],
        ['heebo', 'Heebo — גיאומטרי יציב'],
        ['rubik', 'Rubik — מעוגל וחם'],
        ['noto', 'Noto Sans Hebrew — קלאסי'],
        ['mixed', 'שילוב (Heebo כותרות + Assistant שדות)']
      ]},
      { key: 'editorFont', label: '7. גופן עורך הטקסט', type: 'segmented', options: [
        ['frank', 'Frank Ruhl'],
        ['david', 'David Libre'],
        ['sans', 'גופן ממשק']
      ]},
      { key: 'density', label: '8. צפיפות מידע וריווח', type: 'segmented', options: [
        ['compact', 'קומפקטי'],
        ['balanced', 'מאוזן'],
        ['spacious', 'מרווח']
      ]},
      { key: 'icons', label: '9. סגנון אייקוני SVG', type: 'segmented', options: [
        ['thin', 'קו דק'],
        ['medium', 'קו בינוני'],
        ['duotone', 'דו-גווני']
      ]}
    ]
  },
  {
    id: 'header',
    title: '3. לוגו, כפתור עימוד (bolt) ופס מצב (D-186: אין בר עליון)',
    controls: [
      { key: 'logoStyle', label: '11. תצוגת הלוגו (בשורת הכרטיסיות)', type: 'segmented', options: [
        ['full', 'מלא נוכח'],
        ['compact', 'קומפקטי'],
        ['icon-text', 'אייקון + שם']
      ]},
      { key: 'boltStyle', label: '12. כפתור עימוד (bolt)', type: 'select', options: [
        ['brand-gold', 'כחול-מותג רגיל / זהב פועם בהמתנה'],
        ['quiet-wake', 'שקט רגיל / מתעורר בצבע חד בהמתנה'],
        ['hero-cta', 'CTA מובלט תמיד + מסגרת פועמת']
      ]},
      { key: 'chipStyle', label: '13. סגנון הצ׳יפים', type: 'segmented', options: [
        ['minimal', 'שקטים'],
        ['badges', 'תגיות פסטל'],
        ['ide', 'פס IDE']
      ]}
    ]
  },
  {
    id: 'workspace',
    title: '4. לשוניות, מפריד וחלוקת מסך',
    controls: [
      { key: 'tabsStyle', label: '14. סגנון סרגל הלשוניות', type: 'segmented', options: [
        ['underline', 'קו תחתון'],
        ['segmented', 'מקוטע'],
        ['folder', 'תיקייה']
      ]},
      { key: 'tabIcons', label: '14ד. אייקונים בלשוניות', type: 'segmented', options: [
        ['show', 'מוצגים'],
        ['hide', 'טקסט בלבד']
      ]},
      { key: 'resizerStyle', label: '15. מפריד הגרירה', type: 'segmented', options: [
        ['subtle', 'קו דקיק'],
        ['handle', 'פס + ידית אחיזה']
      ]},
      { key: 'splitContrast', label: '16. הבחנה עבודה ↔ תצוגה', type: 'segmented', options: [
        ['dark-preview', 'תצוגה כהה'],
        ['soft-both', 'שני הצדדים בהירים']
      ]}
    ]
  },
  {
    id: 'editor',
    title: '5. לשונית העורך',
    controls: [
      { key: 'editorFrame', label: '17. שטח הכתיבה', type: 'segmented', options: [
        ['card', 'דף ממוסגר'],
        ['edge', 'שטח מלא']
      ]},
      { key: 'editorToolbar', label: '18. סרגל כלי העורך', type: 'segmented', options: [
        ['slim', 'פס כלים דק'],
        ['card', 'כרטיס מובחן']
      ]},
      { key: 'breakBadges', label: '19. תגי שבירות עמוד (⏎ — תו טיפוגרפי במפה בלבד)', type: 'segmented', options: [
        ['subtle', 'עדינים'],
        ['bold', 'בולטים וחדים']
      ]}
    ]
  },
  {
    id: 'settings',
    title: '6. פאנל ההגדרות (328 פקדים)',
    controls: [
      { key: 'settingsStyle', label: '20. מבנה האקורדיון', type: 'segmented', options: [
        ['cards', 'כרטיסים נפרדים'],
        ['inspector', 'רשימת Inspector']
      ]},
      { key: 'stickySearch', label: '20ג. שורת חיפוש דבוקה', type: 'segmented', options: [
        ['on', 'דבוקה לראש'],
        ['off', 'נגללת']
      ]},
      { key: 'checkboxStyle', label: '21. סגנון תיבות סימון', type: 'segmented', options: [
        ['toggle', 'מתג החלקה'],
        ['square', 'ריבוע V חד']
      ]},
      { key: 'fieldLayout', label: '21ג. פריסת שורת הגדרה', type: 'segmented', options: [
        ['inline', 'שורה אחת'],
        ['stacked', 'תווית מעל פקד']
      ]},
      { key: 'resetBtnStyle', label: '22. כפתור איפוס (reset)', type: 'segmented', options: [
        ['muted', 'שקט תמיד'],
        ['hover', 'במעבר עכבר'],
        ['framed', 'מסגרת ברורה']
      ]},
      { key: 'imudPickerStyle', label: '23. בורר IMUD וסגנונות', type: 'segmented', options: [
        ['featured', 'כרטיס בולט'],
        ['compact', 'פס קומפקטי']
      ]},
      { key: 'subpanelsStyle', label: '24. הרחבות, גופנים ומגבלות', type: 'segmented', options: [
        ['distinct', 'כרטיסים מובחנים'],
        ['unified', 'אחיד עם האקורדיון']
      ]},
      { key: 'panelForm', label: '24ה. צורת לוח ההגדרות', type: 'segmented', options: [
        ['rail', 'טור סמלים'],
        ['accordion', 'אקורדיון'],
        ['tabs', 'כרטיסיות'],
        ['window', 'חלון צף']
      ]},
      { key: 'fieldCols', label: '24ו. טורי שורות ההגדרה', type: 'segmented', options: [
        ['one', 'טור אחד'],
        ['two', 'שני טורים']
      ]}
    ]
  },
  {
    id: 'preview',
    title: '7. התצוגה המקדימה ותיבות השער',
    controls: [
      { key: 'previewBarStyle', label: '25. סרגל התצוגה', type: 'select', options: [
        ['grouped', '3 קבוצות מופרדות (תצוגה | ניווט | ייצוא)'],
        ['floating-zoom', 'סרגל כמוסות צף (Floating Dock)'],
        ['clean-row', 'שורה אחת אוורירית']
      ]},
      { key: 'canvasBg', label: '26. רקע שולחן העמודים', type: 'select', options: [
        ['studio-gray', 'אפור-סטודיו חלק'],
        ['warm-dots', 'אפור-אבן חם + נקודות עדינות'],
        ['navy-lightbox', 'נייבי-פחם עמוק (שולחן אור)'],
        ['soft-light', 'אפור בהיר מאוד']
      ]},
      { key: 'pageShadow', label: '27. צל עמודי הספר', type: 'segmented', options: [
        ['realistic', 'צל נייר עשיר'],
        ['minimal', 'צל נקי מינימלי']
      ]},
      { key: 'placeholderStyle', label: '27ג. עמודי טעינה וירטואליים', type: 'segmented', options: [
        ['shimmer', 'הנצנצות עדינה'],
        ['quiet', 'מסגרת שקטה']
      ]},
      { key: 'highlightStyle', label: '27ד. הדגשות איתור/סמן', type: 'segmented', options: [
        ['pulse', 'פעימה עדינה'],
        ['sharp', 'הדגשה חדה']
      ]},
      { key: 'shaarEditorStyle', label: '28. עורך תיבות שער', type: 'segmented', options: [
        ['cad', 'כחול CAD + ריבוע'],
        ['brand-gold', 'זהב מותג + עגול']
      ]}
    ]
  },
  {
    id: 'testing-motion',
    title: '8. לשונית הבדיקה ואנימציות',
    controls: [
      { key: 'tableStyle', label: '29. טבלאות ממצאים ופרקים', type: 'segmented', options: [
        ['airy', 'אוורירית + דבוקה'],
        ['dense-zebra', 'דחוסה + פסי זברה']
      ]},
      { key: 'severityStyle', label: '30. תגי חומרה', type: 'segmented', options: [
        ['pastel', 'פסטל רך'],
        ['dot', 'נקודה + טקסט'],
        ['solid', 'מלא ובולט']
      ]},
      { key: 'diffLayout', label: '31. תצוגת Diff בהמלצות', type: 'segmented', options: [
        ['side-by-side', 'צד-לצד'],
        ['stacked', 'לפני מעל אחרי']
      ]},
      { key: 'testingFlow', label: '31ה. פריסת לוח הבדיקה', type: 'segmented', options: [
        ['stack', 'מדורים בעמוד'],
        ['cards', 'כרטיסים בטורים']
      ]},
      { key: 'motion', label: '32. קצב אנימציות', type: 'segmented', options: [
        ['snappy', 'זריז (120ms)'],
        ['smooth', 'חלק (200ms)'],
        ['minimal', 'מינימלי']
      ]}
    ]
  }
];

// ---- אייקוני SVG מקומיים בלבד (HTML5 inline SVG ללא URL חיצוני — K-9 / F-03) ----
const ICON_PATHS = {
  palette: '<circle cx="12" cy="12" r="9" class="ico-fill"/><circle cx="8.5" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="7.5" r="1.2" fill="currentColor" stroke="none"/><circle cx="15.5" cy="10" r="1.2" fill="currentColor" stroke="none"/><path d="M12 21a9 9 0 1 1 9-9c0 1.8-1.2 3-3 3h-1.8a1.7 1.7 0 0 0-1.2 2.9c.7.7.3 2.1-1 2.6-.6.3-1.3.5-2 .5Z"/>',
  editor: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" class="ico-fill"/>',
  settings: '<circle cx="12" cy="12" r="3" class="ico-fill"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  proof: '<path d="M5 3h9l5 5v13H5Z" class="ico-fill"/><path d="M14 3v5h5"/><path d="m8.5 14.5 2.3 2.3 4.4-4.8"/>',
  testing: '<circle cx="11" cy="11" r="7" class="ico-fill"/><path d="m21 21-4.3-4.3"/><path d="m8.5 11 1.7 1.7 3.3-3.4"/>',
  sun: '<circle cx="12" cy="12" r="4" class="ico-fill"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z" class="ico-fill"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  reset: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  scrollV: '<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>',
  scrollH: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
  spread: '<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v18H4.5A2.5 2.5 0 0 1 2 18.5Z" class="ico-fill"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v18h7.5a2.5 2.5 0 0 0 2.5-2.5Z" class="ico-fill"/>',
  singlePage: '<rect x="5" y="3" width="14" height="18" rx="2" class="ico-fill"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  zoomIn: '<circle cx="11" cy="11" r="7" class="ico-fill"/><path d="m21 21-4.3-4.3M11 8v6M8 11h6"/>',
  zoomOut: '<circle cx="11" cy="11" r="7" class="ico-fill"/><path d="m21 21-4.3-4.3M8 11h6"/>',
  fitWidth: '<path d="M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4M3 5v14M21 5v14"/>',
  jump: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  html: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 4l-4 16"/>',
  pdf: '<path d="M6 2h8l5 5v15H6Z" class="ico-fill"/><path d="M14 2v5h5M9 13h6M9 17h4"/>',
  zip: '<rect x="4" y="4" width="16" height="16" rx="2" class="ico-fill"/><path d="M12 4v16M10 8h4M10 12h4M10 16h4"/>',
  // ---- **D-189 (04.12): סמלי טור ההגדרות — קווי-מתאר בלבד (לא צבעוניים),
  // אותה שפת עיצוב כמו שאר הסמלים (stroke=currentColor, viewBox 24×24). ----
  font: '<path d="M5 19 10 5l5 14"/><path d="M6.7 14.8h6.6"/><path d="M17 19v-6.5"/><path d="M17 12.5c0-2 4-2 4 0v6.5"/><path d="M17 15.6h4"/>',
  library: '<rect x="3" y="5" width="4.2" height="14" rx="1" class="ico-fill"/><rect x="9" y="5" width="4.2" height="14" rx="1" class="ico-fill"/><path d="M15.4 5.4 19.5 6.5 16.6 19.6 12.5 18.5Z" class="ico-fill"/>',
  import: '<path d="M12 3v9"/><path d="m8.5 8.5 3.5 3.5 3.5-3.5"/><path d="M4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/><path d="M7.5 15.5h9"/>',
  notes: '<path d="M4 7h11M4 11h11M4 15h7"/><path d="m14 18.5 2-5.5 2 5.5"/><path d="M14.7 16.9h2.6"/>',
  gauge: '<path d="M4.5 18.5a8.5 8.5 0 1 1 15 0"/><path d="M12 14.5 15.8 9.5"/><circle cx="12" cy="14.5" r="1.3" class="ico-fill"/>',
  typography: '<path d="M5 5h14M12 5v14"/><path d="M8 19h8"/><path d="M9.5 8.5h5"/>',
  headings: '<path d="M4 5v14M10 5v14M4 12h6"/><path d="M14 7h6M14 11h6M14 15h4"/>',
  ornament: '<path d="M12 6 15 12 12 18 9 12Z" class="ico-fill"/><path d="M5.5 12h1.2M17.3 12h1.2"/><circle cx="3" cy="12" r="0.7" fill="currentColor" stroke="none"/><circle cx="21" cy="12" r="0.7" fill="currentColor" stroke="none"/>',
  headerTop: '<rect x="5" y="3" width="14" height="18" rx="1.6" class="ico-fill"/><path d="M5 8h14"/><path d="M8 11.5h8M8 14.5h5M8 17.5h6"/>',
  toc: '<path d="M4 6h10M4 10h10M4 14h10M4 18h7"/><path d="M17 6h3M17 10h3M17 14h3"/><circle cx="18.5" cy="18" r="0.8" fill="currentColor" stroke="none"/>',
  gridPage: '<rect x="5" y="3" width="14" height="18" rx="1.6" class="ico-fill"/><path d="M5 9h14M5 15h14M12 3v12"/><circle cx="12" cy="18" r="1.6"/>',
  exportAll: '<path d="M12 13.5V4M8.5 7.5 12 4l3.5 3.5"/><path d="M4 14v4.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V14"/><path d="M8 17.5h3.2"/>',
  cpu: '<rect x="7" y="7" width="10" height="10" rx="2"/><rect x="10" y="10" width="4" height="4" rx="1" class="ico-fill"/><path d="M9 2.5v3M15 2.5v3M9 18.5v3M15 18.5v3M2.5 9h3M2.5 15h3M18.5 9h3M18.5 15h3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r="0.8" fill="currentColor" stroke="none"/>',
  puzzle: '<path d="M10 3.5a1.9 1.9 0 0 1 3.8 0c0 1.2 1 1.5 2.1 1.5h1.6a1.5 1.5 0 0 1 1.5 1.5v2.1c0 1.1.3 2.1 1.5 2.1a1.9 1.9 0 0 1 0 3.8c-1.2 0-1.5 1-1.5 2.1v1.8a1.5 1.5 0 0 1-1.5 1.5h-2.1c-1.1 0-2.1.3-2.1 1.5a1.9 1.9 0 0 1-3.8 0c0-1.2-1-1.5-2.1-1.5H5.5A1.5 1.5 0 0 1 4 18.1V16c0-1.1-.3-2.1-1.5-2.1a1.9 1.9 0 0 1 0-3.8c1.2 0 1.5-1 1.5-2.1V6A1.5 1.5 0 0 1 5.5 4.5h2.4c1.1 0 2.1-.3 2.1-1Z"/>',
  // ---- **D-191 (04.12 — אימוץ מלאי-הסמלים, בקשת משתמש):** החלפת כל
  // האימוג'י בסמלי SVG מקומיים באותה שפה — קווי-מתאר בלבד (לא-צבעוניים),
  // stroke=currentColor, viewBox 24×24, מותאמים אוטומטית למצב כהה/בהיר
  // ולאפשרות 9 (thin/medium/duotone). pageBreak נדחה עם D-188 (ביצוע עתידי). ----
  textFile: '<path d="M6 2h12v20H6Z" class="ico-fill"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  docx: '<path d="M6 2h8l4 4v16H6Z" class="ico-fill"/><path d="M14 2v4h4"/><path d="M8.5 11l.9 5 1.6-4 1.6 4 .9-5"/><path d="M9 18h6"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2" class="ico-fill"/><circle cx="8.8" cy="9.4" r="1.8"/><path d="m5.2 18.5 4.3-4.8 3.2 3.6 2.6-2.9 3.7 4.1"/>',
  trash: '<path d="M4 7h16"/><path d="M9.5 7V5.5A1.5 1.5 0 0 1 11 4h2a1.5 1.5 0 0 1 1.5 1.5V7"/><path d="m6.5 7 .9 13h9.2l.9-13"/><path d="M10 11v5.5M14 11v5.5"/>',
  save: '<path d="M5 3h11l3 3v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z" class="ico-fill"/><path d="M8 3v5h7V3"/><path d="M8 21v-6h8v6"/>',
  folderOpen: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  folder: '<path d="M4 20a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4.5l2 2H18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2Z" class="ico-fill"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2" class="ico-fill"/><path d="M8 20h8M12 16v4"/>',
  book: '<path d="M12 6.5C10.5 5 8.5 4.5 4 4.5v14c4.5 0 6.5.5 8 2 1.5-1.5 3.5-2 8-2v-14c-4.5 0-6.5.5-8 2Z"/><path d="M12 6.5v14"/>',
  link: '<path d="m10 13.5 4-4"/><path d="m8 16-1.6 1.6a3.4 3.4 0 0 1-4.8-4.8l3.2-3.2a3.4 3.4 0 0 1 4.8 0"/><path d="m16 8 1.6-1.6a3.4 3.4 0 0 1 4.8 4.8l-3.2 3.2a3.4 3.4 0 0 1-4.8 0"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="1.5" class="ico-fill"/>',
  plug: '<path d="M9 2v5M15 2v5"/><path d="M6 7h12v4a6 6 0 0 1-12 0Z"/><path d="M12 17v5"/>',
  warning: '<path d="M12 3.5 21.5 19.5H2.5Z" class="ico-fill"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r="0.9" fill="currentColor" stroke="none"/>',
  pages: '<rect x="9" y="9" width="11" height="11" rx="2" class="ico-fill"/><path d="M5 15c-1.1 0-2-.9-2-2V5c0-1.1.9-2 2-2h8c1.1 0 2 .9 2 2"/>',
  hash: '<path d="M9 3 7 21M17 3l-2 18M4.5 8.5h16M3 15.5h16"/>',
  model: '<circle cx="6" cy="6" r="2.3" class="ico-fill"/><circle cx="18" cy="7" r="2.3" class="ico-fill"/><circle cx="12" cy="18" r="2.3" class="ico-fill"/><path d="M8.2 6.7 15.7 6.9M7 8 11 16M17 9.2 13.2 16.2"/>',
  bolt: '<path d="M13 2 5 13.5h5L11 22l8-11.5h-5Z" class="ico-fill"/>',
  debug: '<path d="M9 4.5c-2.2 0-2.5 1.8-2.5 3.2 0 2.6-.8 3.3-2.3 4.3 1.5 1 2.3 1.7 2.3 4.3 0 1.4.3 3.2 2.5 3.2"/><path d="M15 4.5c2.2 0 2.5 1.8 2.5 3.2 0 2.6.8 3.3 2.3 4.3-1.5 1-2.3 1.7-2.3 4.3 0 1.4-.3 3.2-2.5 3.2"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  check: '<circle cx="12" cy="12" r="9" class="ico-fill"/><path d="m8 12.2 2.7 2.7L16.2 9.5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  clock: '<circle cx="12" cy="12" r="9" class="ico-fill"/><path d="M12 7v5.2l3.4 2"/>',
  // **D-192:** סמל העזרה (?) — קווי-מתאר לסמלי העזרה שבלוח ההגדרות
  help: '<circle cx="12" cy="12" r="9" class="ico-fill"/><path d="M9.3 9.2a2.75 2.75 0 0 1 5.4.7c0 1.8-2.7 2.1-2.7 4"/><circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none"/>'
};

/** יוצר אלמנט span עם אייקון SVG מקומי (תואם גם Node DOM-shim). */
function createUiIcon(doc, name, size) {
  const span = doc.createElement('span');
  span.className = `ui-ico ui-ico--${name}`;
  span.setAttribute('aria-hidden', 'true');
  const px = size || 15;
  const inner = ICON_PATHS[name] || '';
  if (inner && 'innerHTML' in span) {
    span.innerHTML = `<svg viewBox="0 0 24 24" width="${px}" height="${px}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }
  return span;
}

const VALID_VALUES = {};
for (const sec of SCHEMA_SECTIONS) {
  for (const ctl of sec.controls) {
    VALID_VALUES[ctl.key] = new Set(ctl.options.map((o) => o[0]));
  }
}

function sanitizeConfig(raw) {
  const out = { ...DEFAULT_APPEARANCE };
  if (!raw || typeof raw !== 'object') return out;
  for (const key of Object.keys(DEFAULT_APPEARANCE)) {
    const val = raw[key];
    if (typeof val === 'string' && VALID_VALUES[key] && VALID_VALUES[key].has(val)) {
      out[key] = val;
    }
  }
  return out;
}

function loadSavedConfig() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_APPEARANCE };
    const raw = window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    return sanitizeConfig(JSON.parse(raw));
  } catch (e) {
    return { ...DEFAULT_APPEARANCE };
  }
}

function saveConfig(cfg) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch (e) { /* אחסון חסום — המראה נשמר לסשן הנוכחי */ }
}

// ---- "הסטים שלי" (D-185): סטים אישיים שנוצרים במגירה ונשמרים בדפדפן ----

/** סוואץ' אוטומטי לפי אווירת הקונפיגורציה (מוצג בכרטיס הסט האישי). */
function deriveSwatch(cfg) {
  if (cfg.mode === 'dark') return ['#141A24', '#222B38', '#D4B373'];
  if (cfg.vibe === 'linear') return ['#FFFFFF', '#1B2A41', '#E2E8F0'];
  if (cfg.vibe === 'indesign') return ['#F1F3F5', '#2B3A4E', '#64748B'];
  if (cfg.vibe === 'hybrid') return ['#F2EFE9', '#1B2A41', '#C5A467'];
  return ['#FAF8F3', '#1B2A41', '#C5A467'];
}

/** תיאור אוטומטי קצר לסט אישי (אווירה · מצב · צורת לוח). */
function deriveDesc(cfg) {
  const vibeHe = { editorial: 'הוצאה תורנית', linear: 'סטודיו הייטקי', indesign: 'תחנת דפוס', hybrid: 'שילוב' }[cfg.vibe] || 'מראה';
  const modeHe = cfg.mode === 'dark' ? 'כהה' : 'בהיר';
  const formHe = { accordion: 'אקורדיון', tabs: 'כרטיסיות', window: 'חלון צף' }[cfg.panelForm] || 'אקורדיון';
  return i18n.tF('סט אישי · {vibe} · {mode} · לוח: {form}', { vibe: i18n.t(vibeHe), mode: i18n.t(modeHe), form: i18n.t(formHe) }); // **D-193**
}

/** ולידציה של רשימת סטים אישיים מהאחסון (מבנה וגודל). */
function sanitizeCustomSets(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const it of raw.slice(0, CUSTOM_SETS_MAX)) {
    if (!it || typeof it !== 'object') continue;
    const label = typeof it.label === 'string' && it.label.trim() ? it.label.trim().slice(0, 40) : '';
    if (!label) continue;
    out.push({
      id: typeof it.id === 'string' && it.id ? it.id.slice(0, 64) : `custom-${Date.now()}-${out.length}`,
      label,
      desc: typeof it.desc === 'string' ? it.desc.slice(0, 90) : deriveDesc(sanitizeConfig(it.values)),
      swatch: Array.isArray(it.swatch) && it.swatch.length >= 3 ? it.swatch.slice(0, 3) : null,
      values: sanitizeConfig(it.values),
      savedAt: Number.isFinite(it.savedAt) ? it.savedAt : 0
    });
  }
  return out;
}

function loadCustomSets() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(CUSTOM_SETS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeCustomSets(JSON.parse(raw));
  } catch (e) {
    return [];
  }
}

function persistCustomSets(sets) {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CUSTOM_SETS_STORAGE_KEY, JSON.stringify(sets));
    }
  } catch (e) { /* אחסון חסום — הסטים נשמרים לסשן הנוכחי */ }
}

/**
 * יצירת מנהל המראה (לחצן עליון + מגירה צדדית עם כל 35 האפשרויות, 7 סטים מוכנים,
 * "הסטים שלי" הנוצרים במקום, איפוס וייצוא/ייבוא JSON v2).
 * @param {Document} doc
 * @param {{ appRoot: HTMLElement, onChange?: (key: string|null, cfg: object) => void }} opts
 */
function createAppearanceManager(doc, opts = {}) {
  const appRoot = opts.appRoot;
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
  let config = loadSavedConfig();
  let customSets = loadCustomSets();
  let isOpen = false;

  // מפת בקרי המגירה לסנכרון דו-כיווני (פריסט / איפוס / ייבוא)
  const controlSyncers = new Map();
  let modeQuickBtn = null;

  function applyToDom() {
    if (!appRoot || !appRoot.setAttribute) return;
    for (const [key, attr] of Object.entries(ATTR_MAP)) {
      appRoot.setAttribute(attr, config[key]);
    }
    try {
      if (doc && doc.documentElement && doc.documentElement.setAttribute) {
        doc.documentElement.setAttribute('data-ui-mode', config.mode);
      }
    } catch (e) { /* Node shim */ }
  }

  function syncControls() {
    for (const [key, fn] of controlSyncers) fn(config[key]);
    if (modeQuickBtn) {
      const dark = config.mode === 'dark';
      modeQuickBtn.setAttribute('aria-label', i18n.t(dark ? 'מעבר למצב בהיר' : 'מעבר למצב כהה'));
      modeQuickBtn.title = i18n.t(dark ? 'מעבר למצב בהיר' : 'מעבר למצב כהה');
      modeQuickBtn.textContent = '';
      modeQuickBtn.appendChild(createUiIcon(doc, dark ? 'sun' : 'moon', 15));
      const lbl = doc.createElement('span');
      lbl.className = 'btn-label';
      lbl.textContent = i18n.t(dark ? 'בהיר' : 'כהה');
      modeQuickBtn.appendChild(lbl);
    }
  }

  function setOption(key, value) {
    if (!VALID_VALUES[key] || !VALID_VALUES[key].has(value)) return false;
    if (config[key] === value) return true;
    config = { ...config, [key]: value };
    applyToDom();
    saveConfig(config);
    syncControls();
    if (onChange) onChange(key, { ...config });
    return true;
  }

  function applyPreset(presetId) {
    const p = APPEARANCE_PRESETS.find((x) => x.id === presetId);
    if (!p) return false;
    config = sanitizeConfig(p.values);
    applyToDom();
    saveConfig(config);
    syncControls();
    if (onChange) onChange(null, { ...config });
    return true;
  }

  /** D-185: החלת ערכי מראה גולמיים (סט אישי או ייבוא) — אותו נתיב כמו פריסט. */
  function applyValues(values) {
    config = sanitizeConfig(values);
    applyToDom();
    saveConfig(config);
    syncControls();
    if (onChange) onChange(null, { ...config });
    return true;
  }

  function reset() {
    config = { ...DEFAULT_APPEARANCE };
    applyToDom();
    saveConfig(config);
    syncControls();
    if (onChange) onChange(null, { ...config });
    return true;
  }

  function exportJson() {
    return JSON.stringify({ format: 'imudify-ui-appearance', version: 2, appearance: config, customSets }, null, 2);
  }

  function importJson(jsonText) {
    const parsed = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    const raw = (parsed && parsed.appearance && typeof parsed.appearance === 'object') ? parsed.appearance : parsed;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(i18n.t('מבנה JSON לא תקין'));
    }
    config = sanitizeConfig(raw);
    applyToDom();
    saveConfig(config);
    // **v2 (D-185):** ייבוא "הסטים שלי" יחד עם ההגדרות (v1 ישן — ללא סטים, ממשיך לעבוד)
    if (parsed && Array.isArray(parsed.customSets)) {
      customSets = sanitizeCustomSets(parsed.customSets);
      persistCustomSets(customSets);
      renderCustomSets();
    }
    syncControls();
    if (onChange) onChange(null, { ...config });
    return { ...config };
  }

  // ---- "הסטים שלי" (D-185): שמירת המצב הנוכחי כסט חדש, החלה ומחיקה ----
  function saveCurrentAsCustomSet(label) {
    const name = String(label || '').trim().slice(0, 40);
    if (!name) return null;
    let final = name;
    let n = 2;
    while (customSets.some((s) => s.label === final)) final = `${name} (${n++})`;
    const set = {
      id: `custom-${Date.now()}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      label: final,
      desc: deriveDesc(config),
      swatch: deriveSwatch(config),
      values: { ...config },
      savedAt: Date.now()
    };
    customSets.unshift(set);
    if (customSets.length > CUSTOM_SETS_MAX) customSets.length = CUSTOM_SETS_MAX;
    persistCustomSets(customSets);
    renderCustomSets();
    return set;
  }

  function applyCustomSet(setId) {
    const s = customSets.find((x) => x.id === setId);
    if (!s) return false;
    return applyValues(s.values);
  }

  function deleteCustomSet(setId) {
    const before = customSets.length;
    customSets = customSets.filter((x) => x.id !== setId);
    if (customSets.length === before) return false;
    persistCustomSets(customSets);
    renderCustomSets();
    return true;
  }

  // ---- **D-186:** כרטיסיית «מראה» בשורת הכרטיסיות (לצד עורך/הגדרות/בדיקה) ----
  // מראה של tabbtn; פותח את מגירת המראה (דיאלוג) — aria-expanded מסמן פתיחה.
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'tabbtn tabbtn--appearance';
  button.dataset.action = 'open-appearance';
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-label', i18n.t('הגדרות מראה ועיצוב הממשק'));
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-expanded', 'false');
  button.title = i18n.t('מראה — התאמת מראה הממשק (צבעים, גופנים, צפיפות, פריסה ועוד)');
  const btnIco = createUiIcon(doc, 'palette', 15);
  btnIco.classList.add('tab-icon');
  button.appendChild(btnIco);
  const btnLbl = doc.createElement('span');
  btnLbl.className = 'tab-label';
  btnLbl.textContent = i18n.t('מראה');
  button.appendChild(btnLbl);

  // ---- רקע הצללה + מגירה צדדית ----
  const backdrop = doc.createElement('div');
  backdrop.className = 'appearance-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');

  const drawer = doc.createElement('aside');
  drawer.className = 'appearance-drawer';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-label', i18n.t('הגדרות מראה ועיצוב הממשק'));
  drawer.setAttribute('aria-hidden', 'true');
  drawer.dir = 'rtl';

  // כותרת המגירה
  const head = doc.createElement('div');
  head.className = 'appearance-head';
  const headTitleWrap = doc.createElement('div');
  headTitleWrap.className = 'appearance-title-wrap';
  const headTitle = doc.createElement('h2');
  headTitle.className = 'appearance-title';
  headTitle.textContent = i18n.t('הגדרות מראה הממשק');
  const headSub = doc.createElement('div');
  headSub.className = 'appearance-sub';
  headSub.textContent = i18n.t('39 אפשרויות בזמן אמת · 7 סטים מוכנים + "הסטים שלי" · נשמר בדפדפן (לא משנה עימוד)');
  headTitleWrap.appendChild(headTitle);
  headTitleWrap.appendChild(headSub);

  const headActions = doc.createElement('div');
  headActions.className = 'appearance-head-actions';

  modeQuickBtn = doc.createElement('button');
  modeQuickBtn.type = 'button';
  modeQuickBtn.className = 'btn btn--ghost appearance-quick-mode';
  modeQuickBtn.addEventListener('click', () => setOption('mode', config.mode === 'dark' ? 'light' : 'dark'));

  const resetBtn = doc.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'btn btn--ghost btn--icon';
  resetBtn.setAttribute('aria-label', i18n.t('איפוס מראה לברירת המחדל'));
  resetBtn.title = i18n.t('איפוס כל הגדרות המראה לברירת המחדל');
  resetBtn.appendChild(createUiIcon(doc, 'reset', 15));
  resetBtn.addEventListener('click', () => {
    reset();
    setDrawerStatus(i18n.t('כל הגדרות המראה אופסו לברירת המחדל.'));
  });

  const closeBtn = doc.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn--ghost btn--icon';
  closeBtn.setAttribute('aria-label', i18n.t('סגור הגדרות מראה'));
  closeBtn.title = i18n.t('סגירה (Escape)');
  closeBtn.appendChild(createUiIcon(doc, 'close', 15));
  closeBtn.addEventListener('click', () => close());

  headActions.appendChild(modeQuickBtn);
  headActions.appendChild(resetBtn);
  headActions.appendChild(closeBtn);
  head.appendChild(headTitleWrap);
  head.appendChild(headActions);
  drawer.appendChild(head);

  // גוף גליל של המגירה
  const body = doc.createElement('div');
  body.className = 'appearance-body';

  // ---- **D-193 (04.12 — בקשת משתמש): בורר שפת הממשק — בראש המגירה.**
  // עברית = ברירת המחדל; החלפה לאנגלית נשמרת ב-localStorage ומרעננת את
  // הממשק כולו (מסמך+הגדרות שרדים דרך handoff — ראה browser-entry).
  const langWrap = doc.createElement('div');
  langWrap.className = 'appearance-lang-row';
  const langLbl = doc.createElement('label');
  langLbl.className = 'appearance-lang-label';
  langLbl.setAttribute('for', 'ui-lang-select');
  langLbl.textContent = i18n.t('שפה / Language');
  langWrap.appendChild(langLbl);
  const langSel = doc.createElement('select');
  langSel.className = 'appearance-select';
  langSel.setAttribute('id', 'ui-lang-select');
  langSel.setAttribute('aria-label', i18n.t('שפת הממשק / Interface language'));
  const LANG_OPTIONS = [
    ['he', 'עברית'],
    ['en', 'English']
  ];
  for (const [code, name] of LANG_OPTIONS) {
    const o = doc.createElement('option');
    o.setAttribute('value', code);
    o.textContent = name; // שמות השפות בשפתן — לא מתורגמים
    langSel.appendChild(o);
  }
  langSel.value = i18n.getLang();
  langSel.addEventListener('change', () => {
    const next = langSel.value === 'en' ? 'en' : 'he';
    if (next === i18n.getLang()) return;
    if (typeof opts.onLanguageChange === 'function') {
      opts.onLanguageChange(next); // app-shell: שמירת handoff + ריענון
    } else {
      i18n.setLang(next);
    }
  });
  langWrap.appendChild(langSel);
  const langNote = doc.createElement('div');
  langNote.className = 'appearance-lang-note';
  langNote.textContent = i18n.t('ברירת המחדל — עברית. החלפת השפה מרעננת את הממשק; המסמך וההגדרות נשמרים.');
  langWrap.appendChild(langNote);
  body.appendChild(langWrap);

  // ---- פריסטים מהירים ----
  const presetsWrap = doc.createElement('div');
  presetsWrap.className = 'appearance-presets-wrap';
  const presetsLabel = doc.createElement('div');
  presetsLabel.className = 'appearance-section-label';
  presetsLabel.textContent = i18n.t('ערכות עיצוב מוכנות (לחיצה אחת)');
  presetsWrap.appendChild(presetsLabel);

  const presetsGrid = doc.createElement('div');
  presetsGrid.className = 'appearance-presets';
  for (const p of APPEARANCE_PRESETS) {
    const card = doc.createElement('button');
    card.type = 'button';
    card.className = 'appearance-preset';
    card.dataset.preset = p.id;
    card.setAttribute('aria-label', i18n.tF('החל ערכת מראה: {p.label} — {p.desc}', { 'p.label': p.label, 'p.desc': p.desc }));
    const dots = doc.createElement('span');
    dots.className = 'appearance-swatches';
    dots.setAttribute('aria-hidden', 'true');
    for (const hex of p.swatch) {
      const dot = doc.createElement('span');
      dot.className = 'appearance-swatch';
      if (dot.style) dot.style.background = hex;
      dots.appendChild(dot);
    }
    const name = doc.createElement('span');
    name.className = 'appearance-preset-name';
    name.textContent = i18n.t(p.label); // **D-193:** תרגום בזמן רינדור
    const desc = doc.createElement('span');
    desc.className = 'appearance-preset-desc';
    desc.textContent = i18n.t(p.desc);
    card.appendChild(dots);
    card.appendChild(name);
    card.appendChild(desc);
    card.addEventListener('click', () => {
      applyPreset(p.id);
      setDrawerStatus(i18n.tF('הוחלה ערכת «{p.label}».', { 'p.label': p.label }));
    });
    presetsGrid.appendChild(card);
  }
  presetsWrap.appendChild(presetsGrid);
  body.appendChild(presetsWrap);

  // ---- "הסטים שלי" (D-185): יצירת סטים חדשים מהמצב הנוכחי + החלה/מחיקה ----
  const customWrap = doc.createElement('div');
  customWrap.className = 'appearance-custom-wrap';
  const customLabel = doc.createElement('div');
  customLabel.className = 'appearance-section-label';
  customLabel.textContent = i18n.t('הסטים שלי — יצירת סטים חדשים מהמראה הנוכחי');
  customWrap.appendChild(customLabel);

  const saveRow = doc.createElement('div');
  saveRow.className = 'appearance-save-row';
  const saveInput = doc.createElement('input');
  saveInput.setAttribute('type', 'text');
  saveInput.setAttribute('maxlength', '40');
  saveInput.className = 'appearance-save-input';
  saveInput.setAttribute('aria-label', i18n.t('שם לסט האישי החדש'));
  saveInput.setAttribute('placeholder', i18n.t('שם הסט החדש (למשל: סט מגיה)…'));
  const saveBtn = doc.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn';
  saveBtn.textContent = i18n.t('שמור כסט חדש');
  saveBtn.setAttribute('aria-label', i18n.t('שמור את המראה הנוכחי כסט אישי חדש'));
  saveBtn.addEventListener('click', () => {
    const s = saveCurrentAsCustomSet(saveInput.value);
    if (!s) { setDrawerStatus(i18n.t('יש להזין שם לסט החדש כדי לשמור.')); return; }
    saveInput.value = '';
    setDrawerStatus(i18n.tF('הסט «{s.label}» נשמר והתווסף לרשימה (נשמר בדפדפן).', { 's.label': s.label }));
  });
  saveInput.addEventListener('keydown', (ev) => {
    if (ev && ev.key === 'Enter') { if (ev.preventDefault) ev.preventDefault(); saveBtn.click(); }
  });
  saveRow.appendChild(saveInput);
  saveRow.appendChild(saveBtn);
  customWrap.appendChild(saveRow);

  const customGrid = doc.createElement('div');
  customGrid.className = 'appearance-custom-grid';
  customWrap.appendChild(customGrid);
  const customEmpty = doc.createElement('div');
  customEmpty.className = 'appearance-custom-empty';
  customEmpty.textContent = i18n.t('טרם נשמרו סטים אישיים — כוונו את המראה, תנו שם ושמרו.');
  customWrap.appendChild(customEmpty);
  body.appendChild(customWrap);

  /** בניית/רינדור כרטיסי הסטים האישיים (מחדש לאחר שמירה/מחיקה/ייבוא). */
  function renderCustomSets() {
    if (!customGrid || typeof customGrid.querySelectorAll !== 'function') return;
    for (const old of Array.from(customGrid.children)) old.remove();
    if (customEmpty && customEmpty.style) {
      customEmpty.style.display = customSets.length ? 'none' : 'block';
    }
    for (const s of customSets) {
      const card = doc.createElement('div');
      card.className = 'appearance-custom';
      const main = doc.createElement('button');
      main.type = 'button';
      main.className = 'appearance-custom-main';
      main.setAttribute('aria-label', i18n.tF('החל סט אישי: {s.label} — {s.desc}', { 's.label': s.label, 's.desc': s.desc }));
      const dots = doc.createElement('span');
      dots.className = 'appearance-swatches';
      dots.setAttribute('aria-hidden', 'true');
      const sw = s.swatch || deriveSwatch(s.values);
      for (const hex of sw) {
        const dot = doc.createElement('span');
        dot.className = 'appearance-swatch';
        if (dot.style) dot.style.background = hex;
        dots.appendChild(dot);
      }
      const name = doc.createElement('span');
      name.className = 'appearance-preset-name';
      name.textContent = s.label;
      const badge = doc.createElement('span');
      badge.className = 'appearance-custom-badge';
      badge.textContent = i18n.t('שלי');
      const desc = doc.createElement('span');
      desc.className = 'appearance-preset-desc';
      desc.textContent = s.desc;
      main.appendChild(dots);
      main.appendChild(name);
      main.appendChild(badge);
      main.appendChild(desc);
      main.addEventListener('click', () => {
        if (applyCustomSet(s.id)) setDrawerStatus(i18n.tF('הוחל הסט האישי «{s.label}».', { 's.label': s.label }));
      });
      const del = doc.createElement('button');
      del.type = 'button';
      del.className = 'appearance-custom-del';
      del.appendChild(createUiIcon(doc, 'close', 13)); // **D-191:** ✕ → close (הקיים)
      del.setAttribute('aria-label', i18n.tF('מחק את הסט האישי «{s.label}»', { 's.label': s.label }));
      del.title = i18n.t('מחיקת הסט האישי');
      del.addEventListener('click', (ev) => {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        if (deleteCustomSet(s.id)) setDrawerStatus(i18n.tF('הסט «{s.label}» נמחק.', { 's.label': s.label }));
      });
      card.appendChild(main);
      card.appendChild(del);
      customGrid.appendChild(card);
    }
  }
  renderCustomSets();

  // ---- 8 קבוצות האפשרויות (כל 35 סעיפי השאלון) ----
  const groupsWrap = doc.createElement('div');
  groupsWrap.className = 'appearance-groups';

  for (const sec of SCHEMA_SECTIONS) {
    const det = doc.createElement('details');
    det.className = 'appearance-group';
    if (sec.open) det.open = true;
    const sum = doc.createElement('summary');
    sum.className = 'appearance-group-head';
    sum.textContent = i18n.t(sec.title); // **D-193**
    det.appendChild(sum);

    const list = doc.createElement('div');
    list.className = 'appearance-group-body';

    for (const ctl of sec.controls) {
      const row = doc.createElement('div');
      row.className = 'appearance-field';

      const lbl = doc.createElement('label');
      lbl.className = 'appearance-field-label';
      lbl.textContent = i18n.t(ctl.label);
      const inputId = `ui-opt-${ctl.key}`;

      if (ctl.type === 'select') {
        lbl.setAttribute('for', inputId);
        row.appendChild(lbl);
        const sel = doc.createElement('select');
        sel.className = 'appearance-select';
        sel.setAttribute('id', inputId);
        sel.setAttribute('aria-label', i18n.t(ctl.label));
        for (const [val, txt] of ctl.options) {
          const o = doc.createElement('option');
          o.setAttribute('value', val);
          o.textContent = i18n.t(txt); // **D-193**
          sel.appendChild(o);
        }
        sel.value = config[ctl.key];
        sel.addEventListener('change', () => setOption(ctl.key, sel.value));
        row.appendChild(sel);
        controlSyncers.set(ctl.key, (v) => { sel.value = v; });
      } else {
        row.appendChild(lbl);
        const seg = doc.createElement('div');
        seg.className = 'appearance-seg';
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', i18n.t(ctl.label));
        const segBtns = [];
        for (const [val, txt] of ctl.options) {
          const b = doc.createElement('button');
          b.type = 'button';
          b.className = 'appearance-seg-btn';
          b.dataset.value = val;
          b.textContent = txt;
          b.setAttribute('aria-label', `${ctl.label}: ${txt}`);
          b.setAttribute('aria-pressed', config[ctl.key] === val ? 'true' : 'false');
          b.addEventListener('click', () => setOption(ctl.key, val));
          seg.appendChild(b);
          segBtns.push(b);
        }
        row.appendChild(seg);
        controlSyncers.set(ctl.key, (v) => {
          for (const b of segBtns) {
            const on = b.dataset.value === v;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          }
        });
      }

      list.appendChild(row);
    }

    det.appendChild(list);
    groupsWrap.appendChild(det);
  }
  body.appendChild(groupsWrap);

  // ---- ייצוא / ייבוא JSON של הגדרות מראה (אופליין מלא) ----
  const ioDet = doc.createElement('details');
  ioDet.className = 'appearance-group appearance-io';
  const ioSum = doc.createElement('summary');
  ioSum.className = 'appearance-group-head';
  ioSum.textContent = i18n.t('העתקה / העברה בין מחשבים (JSON)');
  ioDet.appendChild(ioSum);

  const ioBody = doc.createElement('div');
  ioBody.className = 'appearance-group-body';
  const ioArea = doc.createElement('textarea');
  ioArea.className = 'appearance-json';
  ioArea.setAttribute('aria-label', i18n.t('הגדרות מראה בפורמט JSON'));
  ioArea.setAttribute('placeholder', i18n.t('לחץ «ייצא נוכחי» כדי להציג JSON, או הדבק כאן JSON ולחץ «החל»'));
  ioArea.dir = 'ltr';

  const ioBar = doc.createElement('div');
  ioBar.className = 'appearance-io-bar';
  const btnDump = doc.createElement('button');
  btnDump.type = 'button';
  btnDump.className = 'btn btn--ghost';
  btnDump.textContent = i18n.t('ייצא נוכחי');
  btnDump.setAttribute('aria-label', i18n.t('הצג והעתק JSON של הגדרות המראה הנוכחיות'));
  btnDump.addEventListener('click', () => {
    const json = exportJson();
    ioArea.value = json;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(json).catch(() => {});
      }
    } catch (e) { /* clipboard אופציונלי */ }
    setDrawerStatus(i18n.t('הגדרות המראה יוצאו לתיבה (והועתקו אם הדפדפן מתיר).'));
  });

  const btnApplyJson = doc.createElement('button');
  btnApplyJson.type = 'button';
  btnApplyJson.className = 'btn';
  btnApplyJson.textContent = i18n.t('החל JSON');
  btnApplyJson.setAttribute('aria-label', i18n.t('החל הגדרות מראה מה-JSON שבתיבה'));
  btnApplyJson.addEventListener('click', () => {
    try {
      importJson(ioArea.value);
      setDrawerStatus(i18n.t('הגדרות המראה מה-JSON הוחלו ונשמרו.'));
    } catch (e) {
      setDrawerStatus('ייבוא JSON נכשל: ' + (e && e.message ? e.message : 'טקסט לא תקין'));
    }
  });

  ioBar.appendChild(btnDump);
  ioBar.appendChild(btnApplyJson);
  ioBody.appendChild(ioArea);
  ioBody.appendChild(ioBar);
  ioDet.appendChild(ioBody);
  body.appendChild(ioDet);

  drawer.appendChild(body);

  // סטטוס בתחתית המגירה
  const drawerStatus = doc.createElement('div');
  drawerStatus.className = 'appearance-status';
  drawerStatus.setAttribute('role', 'status');
  drawerStatus.setAttribute('aria-live', 'polite');
  drawer.appendChild(drawerStatus);

  function setDrawerStatus(msg) {
    drawerStatus.textContent = String(msg || '');
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    drawer.classList.add('open');
    backdrop.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    button.setAttribute('aria-expanded', 'true');
    if (closeBtn && typeof closeBtn.focus === 'function') closeBtn.focus();
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    drawer.classList.remove('open');
    backdrop.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    button.setAttribute('aria-expanded', 'false');
    if (button && typeof button.focus === 'function') button.focus();
  }

  function toggle() {
    if (isOpen) close(); else open();
  }

  button.addEventListener('click', toggle);
  backdrop.addEventListener('click', close);
  if (typeof doc !== 'undefined' && typeof doc.addEventListener === 'function') {
    doc.addEventListener('keydown', (ev) => {
      if (isOpen && ev && ev.key === 'Escape') {
        if (ev.preventDefault) ev.preventDefault();
        close();
      }
    });
  }

  // החלה ראשונית
  applyToDom();
  syncControls();

  return {
    button,
    drawer,
    backdrop,
    open,
    close,
    toggle,
    isOpen: () => isOpen,
    getConfig: () => ({ ...config }),
    setOption,
    applyPreset,
    reset,
    exportJson,
    importJson,
    // **D-185 — "הסטים שלי":**
    getCustomSets: () => customSets.map((s) => ({ ...s, values: { ...s.values } })),
    saveCustomSet: saveCurrentAsCustomSet,
    applyCustomSet,
    deleteCustomSet
  };
}

module.exports = {
  createAppearanceManager,
  createUiIcon,
  DEFAULT_APPEARANCE,
  APPEARANCE_PRESETS,
  APPEARANCE_STORAGE_KEY,
  CUSTOM_SETS_STORAGE_KEY
};
