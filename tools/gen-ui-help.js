#!/usr/bin/env node
// tools/gen-ui-help.js — מייצר src/ui/help-registry.js מ־bindings.generated.js (D-192)
//
// **D-192 (04.12 — בקשת משתמש):** «הסר את כל הטקסט שנמצא מתחת לחלק מההגדרות,
// הוסף סמל עזרה לכל הגדרה שבריחוף עליו יופיע טקסט עם הסבר נרחב להגדרה
// ולאפשרויות הבחירה השונות».
// מקור התוכן: הרישום (bindings.generated.js — type/enum/min/max/def) + טבלאות
// התוכן שלהלן (תוויות אנגליות ל־D-193, הקשר פאנל, תבניות סוג, פירוט אפשרויות
// enum והסברים ייעודיים להגדרות מפתח). הפלט נצרך ע"י settings-panel.js לבניית
// הטוליפ העשיר; הערות הרישום (note) נשארות ברישום בלבד — ההסבר למשתמש כאן
// כתוב עברית צחה (בלי מזהי D-xxx פנימיים).
'use strict';

const fs = require('fs');
const path = require('path');

const RED = path.resolve(__dirname, '..');
const { BINDINGS, PANELS } = require(path.join(RED, 'ui/precise/bindings.generated'));

// ---------------------------------------------------------------------------
// 1) תוויות אנגלית לכל מזהה (D-193 — ערכת השפה). מפתח = מזהה ההגדרה.
// ---------------------------------------------------------------------------
const EN_LABELS = {
  // ---- GRID: רשת העמוד ומספור ----
  'page-size': 'Page size',
  'grid-col-width-pct': 'Column width (%)',
  'grid-margin-side-pct': 'Side margins (%)',
  'grid-gutter-pct': 'Gutter between columns (%)',
  'grid-block-gap-pct': 'Gap between blocks (%)',
  'margin-top-px': 'Top margins (px)',
  'margin-bottom-px': 'Bottom margins (px)',
  'binding-offset-px': 'Binding offset (px)',
  'h2-top-offset': 'H2 top offset (px)',
  'column-divider-style': 'Column divider style',
  'page-num-format': 'Page numbering format',
  'gematria-geresh': 'Geresh in gematria numbering (folio & note markers)',
  'page-num-clean-language': 'Clean language in page numbers (ער rather than רע)',
  'page-num-frame': 'Page number frame',
  'page-num-position': 'Page number position',
  'page-num-initial-value': 'Numbering initial value',
  'page-num-font': 'Page number font (empty = body)',
  'page-num-size-pt': 'Page number size (pt)',
  'page-num-color': 'Page number color',
  'page-num-start-idx': 'Folio display start page (internal)',
  'count-shaar-pages': 'Main title page — counted in numbering',
  'count-shaar-back-pages': 'Back title page — counted in numbering',
  'count-shaar-sub-pages': 'Sub title page — counted in numbering',
  'count-toc-pages': 'Table of contents — counted in numbering',
  'count-blank-pages': 'Blank pages — counted in numbering',
  'show-folio-shaar-main': 'Main title page — show folio (when counted)',
  'show-folio-shaar-back': 'Back title page — show folio (when counted)',
  'show-folio-shaar-sub': 'Sub title page — show folio (when counted)',
  'show-folio-blank': 'Blank pages — show folio (when counted)',
  'odd-start-h0': 'Foreword (H0) — start on an odd page',
  'odd-start-h1': 'Part / sub title page (H1) — start on an odd page',
  'odd-start-h2': 'H2 — start on an odd page',
  'odd-start-toc': 'Table of contents — start on an odd page',
  'count-endnote-pages': 'Count endnote pages in numbering',
  // ---- TYPO: טיפוגרפיה וגוף הטקסט ----
  'body-font': 'Body text font',
  'body-color': 'Body text color',
  'body-font-size-pt': 'Body text size (pt)',
  'body-line-height': 'Line height (ratio)',
  'paren-style-scale': 'Parentheses scale',
  'paren-font': 'Parenthesized text font (empty = body)',
  'first-word-mode': 'First word mode',
  'first-word-length': 'First word length (words)',
  'first-word-threshold-lines': 'Minimum paragraph lines for a window',
  'first-word-align-cap-top': 'Align first word cap to body baseline',
  'first-word-size-em': 'First word size (em)', 'first-line-indent-em': 'First-line indent depth (em)',
  'first-word-font': 'First word font',
  'first-word-color': 'First word color',
  'dh-auto-detect': 'Auto-detect the opening quote (dibur hamatchil)',
  'dh-marks': 'Opening quote from marks in the text',
  'dh-mark-open': 'Opening quote: opening mark',
  'dh-mark-close': 'Opening quote: closing mark',
  'dh-bold': 'Bold opening quote',
  'dh-gap-em': 'Space after the opening quote',
  'dh-header-words': 'Quote range in the header: words per quote',
  'dh-font': 'Opening quote font',
  'dh-color': 'Opening quote color',
  'heading-0-body-font': 'Foreword body font',
  'heading-0-body-size-pt': 'Foreword body size (pt)',
  'endnote-title-font': 'Endnote pages title font',
  'body-last-line-align': 'Last line alignment in a paragraph',
  'last-line-fill-max-gap': 'Last-line fill: widest space between words (%)', 'last-line-fill-min-gap': 'Last-line fill: narrowest space between words (%)',
  'last-line-fill-fallback': 'Last-line fill: alignment of a line that cannot be filled',
  'no-break-phrases': 'Phrases kept on one line (“Rabbi Akiva”, “Siman 37”)',
  'shaar-dash-keep': 'A dash on a title page never starts a line',
  'part-intro-align': 'Alignment of the part-opening text',
  'keep-gershayim': 'Print gershayim (״), not a geresh (׳)',
  // ---- HEADINGS: כותרות 0–7 ----
  'heading-0-mode': 'Heading 0 — mode',
  'heading-0-font': 'Heading 0 — font',
  'heading-0-color': 'Heading 0 — color',
  'heading-0-size-pt': 'Heading 0 — size (pt)',
  'heading-1-mode': 'Heading 1 — mode',
  'heading-1-font': 'Heading 1 — font',
  'heading-1-size-pt': 'Heading 1 — size (pt)',
  'heading-2-mode': 'Heading 2 — mode',
  'heading-2-font': 'Heading 2 — font',
  'heading-2-color': 'Heading 2 — color',
  'heading-2-size-pt': 'Heading 2 — size (pt)',
  'heading-3-mode': 'Heading 3 — mode',
  'heading-3-font': 'Heading 3 — font',
  'heading-3-color': 'Heading 3 — color',
  'heading-3-size-pt': 'Heading 3 — size (pt)',
  'heading-4-mode': 'Heading 4 — mode',
  'heading-4-font': 'Heading 4 — font',
  'heading-4-color': 'Heading 4 — color',
  'heading-4-size-pt': 'Heading 4 — size (pt)',
  'heading-5-mode': 'Heading 5 — mode',
  'heading-5-font': 'Heading 5 — font',
  'heading-5-color': 'Heading 5 — color',
  'heading-5-size-pt': 'Heading 5 — size (pt)',
  'heading-6-mode': 'Heading 6 — mode',
  'heading-6-font': 'Heading 6 — font',
  'heading-6-color': 'Heading 6 — color',
  'heading-6-size-pt': 'Heading 6 — size (pt)',
  'heading-7-mode': 'Heading 7 — mode',
  'heading-7-font': 'Heading 7 — font',
  'heading-7-color': 'Heading 7 — color',
  'heading-7-size-pt': 'Heading 7 — size (pt)',
  'siman-enabled': 'Automatic “Siman” above every H2',
  'siman-reset-on-part': '“Siman” — reset the counter each part',
  'siman-font': '“Siman” — font',
  'siman-orn-kind': '“Siman” — separate ornament (none = no ornament)',
  'siman-orn-position': '“Siman” — ornament position',
  'siman-size-pt': '“Siman” — size (pt)',
  // ---- HEADERS: כותרות עליונות ----
  'header-enabled': 'Running heads enabled',
  'header-recto-right-source': 'Recto page — right slot source',
  'header-recto-center-source': 'Recto page — center slot source',
  'header-recto-left-source': 'Recto page — left slot source',
  'header-verso-right-source': 'Verso page — right slot source',
  'header-verso-center-source': 'Verso page — center slot source',
  'header-verso-left-source': 'Verso page — left slot source',
  'header-verso-same-as-recto': 'Verso head identical to recto',
  'header-preset': 'Running heads preset',
  'split-book-title': 'Split book title across pages (half on each side)',
  'header-separator-line': 'Separator line under the running head',
  'header-long-title': 'Long title in the running head',
  'header-opening-dedicated': 'Dedicated head for opening pages',
  'header-opening-right-source': 'Opening pages — right slot source',
  'header-opening-center-source': 'Opening pages — center slot source',
  'header-opening-left-source': 'Opening pages — left slot source',
  'header-recto-right-align': 'Recto page — right slot — alignment',
  'header-recto-right-width-pct': 'Recto page — right slot — width (%)',
  'header-recto-right-font': 'Recto page — right slot — font',
  'header-recto-right-color': 'Recto page — right slot — color',
  'header-recto-right-size-pt': 'Recto page — right slot — size (pt)',
  'header-recto-right-custom-text': 'Recto page — right slot — custom text',
  'header-recto-center-align': 'Recto page — center slot — alignment',
  'header-recto-center-width-pct': 'Recto page — center slot — width (%)',
  'header-recto-center-font': 'Recto page — center slot — font',
  'header-recto-center-color': 'Recto page — center slot — color',
  'header-recto-center-size-pt': 'Recto page — center slot — size (pt)',
  'header-recto-center-custom-text': 'Recto page — center slot — custom text',
  'header-recto-left-align': 'Recto page — left slot — alignment',
  'header-recto-left-width-pct': 'Recto page — left slot — width (%)',
  'header-recto-left-font': 'Recto page — left slot — font',
  'header-recto-left-color': 'Recto page — left slot — color',
  'header-recto-left-size-pt': 'Recto page — left slot — size (pt)',
  'header-recto-left-custom-text': 'Recto page — left slot — custom text',
  'header-verso-right-align': 'Verso page — right slot — alignment',
  'header-verso-right-width-pct': 'Verso page — right slot — width (%)',
  'header-verso-right-font': 'Verso page — right slot — font',
  'header-verso-right-color': 'Verso page — right slot — color',
  'header-verso-right-size-pt': 'Verso page — right slot — size (pt)',
  'header-verso-right-custom-text': 'Verso page — right slot — custom text',
  'header-verso-center-align': 'Verso page — center slot — alignment',
  'header-verso-center-width-pct': 'Verso page — center slot — width (%)',
  'header-verso-center-font': 'Verso page — center slot — font',
  'header-verso-center-color': 'Verso page — center slot — color',
  'header-verso-center-size-pt': 'Verso page — center slot — size (pt)',
  'header-verso-center-custom-text': 'Verso page — center slot — custom text',
  'header-verso-left-align': 'Verso page — left slot — alignment',
  'header-verso-left-width-pct': 'Verso page — left slot — width (%)',
  'header-verso-left-font': 'Verso page — left slot — font',
  'header-verso-left-color': 'Verso page — left slot — color',
  'header-verso-left-size-pt': 'Verso page — left slot — size (pt)',
  'header-verso-left-custom-text': 'Verso page — left slot — custom text',
  // ---- NOTES: הערות שוליים וסיום ----
  'note-placement-mode': 'Note placement mode',
  'footnotes-enabled': 'Footnotes enabled',
  'footnote-marker-style': 'Note marker style',
  'footnote-marker-superscript': 'Marker in body — superscript',
  'footnote-marker-body-size-pt': 'Marker size in body (pt)',
  'footnote-marker-list-size-pt': 'Marker size in list (pt; 0 = as note body)',
  'footnote-reset-policy': 'Note counter reset policy',
  'footnote-columns': 'Footnote columns',
  'footnote-body-size-pt': 'Footnote body size (pt)',
  'footnote-separator-rule': 'Footnote bar separator rule',
  'pdf-note-links': 'Marker ↔ note links in PDF',
  'fn-layout-mode': 'Notes layout mode (block / continuous)',
  'footnote-run-on': 'Run-on notes — next note continues the previous',
  'footnote-last-line': 'Run-on notes — last line', 'footnote-rule-gap-px': 'Gap above the notes (px)',
  'band-balance': 'Level the columns above a wide heading', 'image-text-gap-px': 'Gap between an image and the text beside it (px)',
  'toc-layout': 'TOC — layout of the original style', 'toc-number-font': 'TOC — page number font (empty = as the line)', 'toc-number-color': 'TOC — page number color',
  'fn-placement-mode': 'Where a note starts',
  'endnote-title-text': 'Endnote pages title',
  'endnote-columns': 'Endnote columns',
  'endnote-scope': 'Where end notes are printed',
  'f-note-body-font': 'Footnote body font',
  's-note-body-font': 'Side-note body font',
  'side-note-align': 'Side-note headings alignment',
  'side-note-anchor': 'Side heading height against its paragraph', 'side-note-offset-mm': 'Side heading offset (mm; minus = up)',
  'f-note-body-color': 'Footnote body color',
  's-note-body-color': 'Side-note body color',
  'fn-bar-max-height-px': 'Footnote bar max height (px)',
  'long-footnote-policy': 'Long note policy',
  // ---- QUALITY: איכות עימוד ----
  'prevent-widows-top': 'Prevent widows at top of page',
  'prevent-widows-bottom': 'Prevent widows at bottom of page',
  'prevent-orphans-top': 'Prevent orphans at top of page',
  'prevent-orphans-bottom': 'Prevent orphans at bottom of page',
  'widow-strictness': 'Widow/orphan strictness',
  'runt-min-width-pct': 'Minimum width for a runt line (%)',
  'balance-chapter-end': 'Chapter-end balancing',
  'residual-balance-mode': 'Residual balancing — mode',
  'residual-min-lines': 'Residual balancing — minimum lines',
  'residual-max-tighten': 'Residual balancing — maximum tighten',
  'residual-max-stretch': 'Residual balancing — maximum stretch',
  'residual-scope-chapter-end': 'Residual balancing — at chapter end',
  'residual-scope-before-band': 'Residual balancing — before a single-column band',
  'allow-terminal-residual-fallback': 'Terminal residual allowed as fallback',
  'imbalance-max-delta-px': 'Column imbalance threshold (px)',
  'aq-enabled': 'Automatic quality (AQ) enabled',
  'balance-profile': 'Balancing ranges profile (AQ)',
  'aq-word-spacing-min': 'AQ — minimum word spacing',
  'aq-word-spacing-max': 'AQ — maximum word spacing',
  'aq-stretch-to-bottom': 'AQ — stretch to bottom',
  'aq-compress-first': 'AQ — compress before stretching',
  // ---- ORNAMENTS: עיטורים וגרפיקה ----
  'h2-orn-scope': 'H2 ornament scope',
  'h2-orn-top': 'H2 top ornament',
  'h2-orn-bottom': 'H2 bottom ornament',
  'h2-orn-side': 'H2 side ornament',
  'h2-orn-fit-to-text': 'Fit H2 ornament to text',
  'h3-side-orn': 'H3 side ornaments',
  'h3-side-orn-height-em': 'H3 side ornament height (em)',
  'chapter-end-ornament': 'Chapter-end ornament',
  'chapter-end-ornament-w-em': 'Chapter-end ornament width (em)',
  'chapter-end-ornament-h-em': 'Chapter-end ornament height (em)',
  'heading-dividers-h3-h6': 'H3–H6 heading dividers',
  'shaar-main-divider': 'Main title page divider line',
  'shaar-sub-divider': 'Sub title page divider line',
  // ---- TOC: תוכן העניינים ----
  'toc-general-enabled': 'General table of contents enabled',
  'toc-detail-enabled': 'Detailed table of contents enabled',
  'general-toc-count-numbering': 'Count TOC lines in general numbering',
  'detailed-toc-count-numbering': 'Count TOC lines in detailed numbering',
  'general-toc-show-numbering': 'Show folio on general TOC pages',
  'toc-count-row-numbers': 'TOC row numbers (internal)',
  'detailed-toc-show-numbering': 'Show folio on detailed TOC pages',
  'toc-level-1-show': 'TOC level 1 — show',
  'toc-level-1-inline': 'TOC level 1 — inline entry (dotted line)',
  'toc-general-level-1-size-pt': 'General TOC — level 1 — line size (pt)',
  'toc-general-level-1-font': 'General TOC — level 1 — line font (empty = heading font)',
  'toc-level-2-show': 'TOC level 2 — show',
  'toc-level-2-inline': 'TOC level 2 — inline entry (dotted line)',
  'toc-general-level-2-size-pt': 'General TOC — level 2 — line size (pt)',
  'toc-detail-level-2-size-pt': 'Detailed TOC — level 2 — line size (pt)',
  'toc-general-level-2-font': 'General TOC — level 2 — line font (empty = heading font)',
  'toc-detail-level-2-font': 'Detailed TOC — level 2 — line font (empty = heading font)',
  'toc-level-3-show': 'TOC level 3 — show',
  'toc-level-3-inline': 'TOC level 3 — inline entry (dotted line)',
  'toc-general-level-3-size-pt': 'General TOC — level 3 — line size (pt)',
  'toc-detail-level-3-size-pt': 'Detailed TOC — level 3 — line size (pt)',
  'toc-general-level-3-font': 'General TOC — level 3 — line font (empty = heading font)',
  'toc-detail-level-3-font': 'Detailed TOC — level 3 — line font (empty = heading font)',
  'toc-level-4-show': 'TOC level 4 — show',
  'toc-level-4-inline': 'TOC level 4 — inline entry (dotted line)',
  'toc-general-level-4-size-pt': 'General TOC — level 4 — line size (pt)',
  'toc-detail-level-4-size-pt': 'Detailed TOC — level 4 — line size (pt)',
  'toc-general-level-4-font': 'General TOC — level 4 — line font (empty = heading font)',
  'toc-detail-level-4-font': 'Detailed TOC — level 4 — line font (empty = heading font)',
  'toc-level-5-show': 'TOC level 5 — show',
  'toc-level-5-inline': 'TOC level 5 — inline entry (dotted line)',
  'toc-general-level-5-size-pt': 'General TOC — level 5 — line size (pt)',
  'toc-detail-level-5-size-pt': 'Detailed TOC — level 5 — line size (pt)',
  'toc-general-level-5-font': 'General TOC — level 5 — line font (empty = heading font)',
  'toc-detail-level-5-font': 'Detailed TOC — level 5 — line font (empty = heading font)',
  'toc-level-6-show': 'TOC level 6 — show',
  'toc-level-6-inline': 'TOC level 6 — inline entry (dotted line)',
  'toc-general-level-6-size-pt': 'General TOC — level 6 — line size (pt)',
  'toc-detail-level-6-size-pt': 'Detailed TOC — level 6 — line size (pt)',
  'toc-general-level-6-font': 'General TOC — level 6 — line font (empty = heading font)',
  'toc-detail-level-6-font': 'Detailed TOC — level 6 — line font (empty = heading font)',
  'index-sources-enabled': 'Source index at the end', 'index-subjects-enabled': 'Subject index at the end',
  'index-subjects-headings': 'Subject index — headings included', 'index-subjects-terms': 'Subject index — terms to find in the text',
  'index-columns': 'Indexes — columns', 'index-size-pt': 'Indexes — size (pt)', 'index-font': 'Indexes — font (empty = as TOC level 3)',
  'ornaments-as-font': 'Ornaments as a font (instead of SVG)',
  'fn2-enabled': 'Two note series (sources apart)', 'fn2-prefix': 'Second series — opening word',
  'fn2-marker-style': 'Second series — marker style', 'fn2-position': 'Second series — position',
  'fn2-run-on': 'Second series — run on', 'fn2-separator-rule': 'Second series — separator rule', 'fn2-font': 'Second series — font (empty = as the notes)',
  'toc-general-style': 'General TOC — style', 'toc-detail-style': 'Detailed TOC — style',
  'toc-extended-enabled': 'Extended TOC — every siman with a summary', 'toc-summary-size-pt': 'Extended TOC — summary size (pt)',
  'toc-title-font': 'TOC title font (empty = as H2)',
  'toc-title-size-pt': 'TOC title size (pt)',
  // ---- THEMES: ערכות נושא, שערים ורקעים ----
  'background-color': 'Page background color',
  'background-opacity': 'Background opacity',
  'theme-set-id': 'Active theme set',
  'imud-theme-set': 'Boot title-page set (number; 0 = none)',
  'shaar-main-image': 'Main title page image',
  'shaar-sub-image': 'Sub title page image',
  'shaar-back-enabled': 'Back title page enabled',
  'background-page-type': 'Page class for the background',
  'background-image': 'Background image',
  'background-texture': 'Background texture',
  'background-inset-mm': 'Background inset from margins (mm)',
  'page-bg-regular-mode': 'Text page background — mode',
  'page-bg-regular-color': 'Text page background — color',
  'page-bg-regular-image': 'Text page background — asset (image/texture)',
  'page-bg-regular-opacity': 'Text page background — opacity %',
  'page-bg-toc-first-mode': 'TOC background — first page — mode',
  'page-bg-toc-first-color': 'TOC background — first page — color',
  'page-bg-toc-first-image': 'TOC background — first page — asset',
  'page-bg-toc-first-opacity': 'TOC background — first page — opacity %',
  'page-bg-toc-last-mode': 'TOC background — last page — mode',
  'page-bg-toc-last-color': 'TOC background — last page — color',
  'page-bg-toc-last-image': 'TOC background — last page — asset',
  'page-bg-toc-last-opacity': 'TOC background — last page — opacity %',
  'page-bg-toc-regular-mode': 'TOC background — regular pages — mode',
  'page-bg-toc-regular-color': 'TOC background — regular pages — color',
  'page-bg-toc-regular-image': 'TOC background — regular pages — asset',
  'page-bg-toc-regular-opacity': 'TOC background — regular pages — opacity %',
  'page-bg-h0-open-mode': 'H0 foreword opening — background mode',
  'page-bg-h0-open-color': 'H0 foreword opening — background color',
  'page-bg-h0-open-image': 'H0 foreword opening — background asset',
  'page-bg-h0-open-opacity': 'H0 foreword opening — opacity %',
  'page-bg-h2-open-mode': 'H2 opening — background mode',
  'page-bg-h2-open-color': 'H2 opening — background color',
  'page-bg-h2-open-image': 'H2 opening — background asset',
  'page-bg-h2-open-opacity': 'H2 opening — opacity %',
  'imud-shaar-main': 'Main title page design (IMUD library)',
  'imud-shaar-sub': 'Sub title page design (IMUD library)',
  'imud-shaar-back': 'Back title page design (IMUD library)',
  'imud-orn-top': 'H2 top ornament (IMUD)',
  'imud-orn-bottom': 'H2 bottom ornament (IMUD)',
  'imud-orn-side': 'Side ornament (IMUD)',
  'imud-chapter-end': 'Chapter-end ornament (IMUD)',
  'imud-book-title': 'Book title on the title page (override)',
  'imud-book-subtitle': 'Book subtitle on the title page',
  'imud-book-back-copyright': 'Back title page — copyright text',
  'imud-book-back-publishing': 'Back title page — publisher line',
  'imud-book-back-contact': 'Back title page — contact details',
  'imud-book-back-extra': 'Back title page — free text',
  'shaar-main-enabled': 'Main title page enabled (as in source)',
  'shaar-sub-enabled': 'Sub title page for every part (as in source)',
  'enable-shaar-box-editor': 'Title box editor in preview (drag)',
  'shaar-box-positions': 'Title box positions (JSON — in-preview editor)',
  'shaar-title-font': 'Title page — book title font',
  'shaar-title-color': 'Title page — book title color',
  'shaar-title-size-pt': 'Title page — book title size (pt)',
  'shaar-subtitle-font': 'Title page — subtitle font',
  'shaar-subtitle-color': 'Title page — subtitle color',
  'shaar-subtitle-size-pt': 'Title page — subtitle size (pt)',
  'shaar-desc-font': 'Title page — description font',
  'shaar-desc-color': 'Title page — description color',
  'shaar-desc-size-pt': 'Title page — description size (pt)',
  'shaar-sections-font': 'Title page — edition details font',
  'shaar-sections-color': 'Title page — edition details color',
  'shaar-sections-size-pt': 'Title page — edition details size (pt)',
  'shaar-author-font': 'Title page — author name font',
  'shaar-author-color': 'Title page — author name color',
  'shaar-author-size-pt': 'Title page — author name size (pt)',
  'shaar-year-font': 'Title page — place & year font',
  'shaar-year-color': 'Title page — place & year color',
  'shaar-year-size-pt': 'Title page — place & year size (pt)',
  'shaar-sub-subtitle-size-pt': 'Part title page — second line size (pt)',
  'shaar-back-header-size-pt': 'Back title page — “All rights reserved” size (pt)', 'shaar-back-copyright-size-pt': 'Back title page — rights details size (pt)',
  'shaar-back-publishing-size-pt': 'Back title page — publisher size (pt)', 'shaar-back-contact-size-pt': 'Back title page — contact size (pt)',
  'shaar-back-extra-size-pt': 'Back title page — extra details size (pt)',
  'shaar-back-text-font': 'Back title page — text font',
  'shaar-back-text-color': 'Back title page — text color',
  'imud-book-desc': 'Description (title page — detailed subject)',
  'imud-book-sections': 'Edition details (title page)',
  'imud-book-author': 'Author name (title page)',
  'imud-book-year': 'Place and year of publication (title page)',
  'shaar-back-text': 'Back title page text (copyright notice)',
  // ---- NOTES / תחביר ----
  'en-line-prefix': 'Endnote line prefix (empty = disabled)',
  'fn-delim-open': 'Footnote opening delimiter',
  'fn-delim-close': 'Footnote closing delimiter',
  // ---- ADVANCED / EXPORT ----
  'trace-verbosity': 'Trace logging level',
  'diagnostics-enabled': 'Diagnostics enabled',
  'audit-stage-snapshots': 'Stage snapshots at checkpoints (causal diagnostics)',
  'offline-guard': 'Offline guard (exit 7)',
  'debounce-light-change-ms': 'Light changes debounce (ms)',
  'underfill-threshold': 'Sparse page threshold (%) — 0 = off',
  'apply-mode': 'Change application mode (live typesetting)',
  'ui-panels-default': 'Settings panels on startup (collapsed / open)',
  'editor-startup': 'Editor startup (empty / sample document)',
  'measure-impl': 'Measurement implementation (internal)',
  'pdf-crop-marks': 'Crop marks in the PDF',
  'export-bleed-mm': 'Bleed beyond the trim line (mm)',
  'export-html-page-rules': 'Standalone HTML page rules (internal)'
};

// ---------------------------------------------------------------------------
// 2) הקשר פאנל — משפט פתיחה לטוליפ (מה האזור שבו ההגדרה חיה).
// ---------------------------------------------------------------------------
const PANEL_CONTEXT = {
  GRID: {
    he: 'רשת העמוד — גודל העמוד, הטורים, השוליים ומספור העמודים',
    en: 'the page grid — page size, columns, margins and page numbering'
  },
  TYPO: {
    he: 'טיפוגרפיה של גוף הטקסט — הגופן, הגודל, יחס השורות והמילה הראשונה',
    en: 'body typography — the font, size, line ratio and first word'
  },
  HEADINGS: {
    he: 'מערך הכותרות ברמות 0–7 — אופן הצגתן, גופניהן, צבעיהן וגדליהן',
    en: 'the heading hierarchy, levels 0–7 — modes, fonts, colors and sizes'
  },
  HEADERS: {
    he: 'הכותרות העליונות (running heads) — השורה הרצה בראש כל עמוד',
    en: 'running heads — the line running at the top of every page'
  },
  NOTES: {
    he: 'מערכת ההערות — הערות שוליים, הערות סיום והערות צד',
    en: 'the notes system — footnotes, endnotes and side notes'
  },
  QUALITY: {
    he: 'איכות העימוד — מניעת אלמנות ויתומים, איזון טורים ואיכות אוטומטית (AQ)',
    en: 'typesetting quality — widow/orphan control, column balancing and automatic quality (AQ)'
  },
  ORNAMENTS: {
    he: 'העיטורים והגרפיקה — קישוטים לכותרות, לסימנים ולסיום פרקים',
    en: 'ornaments and graphics — decorations for headings, simanim and chapter ends'
  },
  TOC: {
    he: 'תוכן העניינים — מבנהו, רמות התצוגה, הגופנים והמספור',
    en: 'the table of contents — structure, displayed levels, fonts and numbering'
  },
  THEMES: {
    he: 'ערכות הנושא — שערים, רקעים, עיצובים מוכנים מספריית IMUD וטקסטים קבועים',
    en: 'theme sets — title pages, backgrounds, ready-made IMUD designs and fixed texts'
  },
  EXPORT: {
    he: 'הייצוא — הגדרות HTML, PDF ו-ZIP',
    en: 'export — HTML, PDF and ZIP settings'
  },
  ADVANCED: {
    he: 'ההגדרות המתקדמות — מנוע, מדידה, אבחון ומדיניות שינויים',
    en: 'advanced settings — engine, measurement, diagnostics and change policy'
  }
};

// ---------------------------------------------------------------------------
// 3) פירוט אפשרויות — לכל ערך enum משמעות קצרה (עברית + אנגלית).
//    הטוליפ מציג את הרשימה המלאה של האפשרויות עם ההסברים האלה.
// ---------------------------------------------------------------------------
// ערך שמופיע בכמה הגדרות במובן שונה: «ערך@הגדרה» (* במקום ספרה) — גובר על «ערך»
const OPT_HELP = {
  // סגנון תוכן העניינים
  'classic': { he: 'הסגנון המקורי — שורה לכל סימן, והסעיפים ברצף מתחתיה.', en: 'Original — one line per siman, with its sections running below.' },
  'dotted': { he: 'שורות מנוקדות — שורה לכל כותרת, נקודות עד מספר העמוד.', en: 'Dotted lines — one line per heading, dots up to the page number.' },
  'columns': { he: 'שני טורים — שורות מנוקדות בשני טורים, ושם החלק במרכז.', en: 'Two columns — dotted lines in two columns, part names centred.' },
  'numbers': { he: 'מספרים בימין — טור מספרי עמודים בצד ימין, וקו מתחת לשם החלק.', en: 'Numbers first — page numbers in a right-hand column, with a rule under each part.' },
  'tighten-then-loosen': { he: 'הידוק, ואז דחיפה, ואז איזון — הסולם המלא (מומלץ).', en: 'Tighten, then push, then balance — the full ladder (recommended).' },
  'loosen-only': { he: 'רק דחיפת שורות מהעמוד הקודם (מתיחה עד המקסימום).', en: 'Push lines from the previous page only (stretching up to the maximum).' },
  'tighten-only': { he: 'רק הידוק העמוד הקודם (עד שיעור ההידוק).', en: 'Tighten the previous page only (down to the tighten ratio).' },
  'balance-only': { he: 'רק איזון השארית בין הטורים, בלי לגעת בעמוד הקודם.', en: 'Balance the residual across columns only, without touching the previous page.' },
  'justify@part-intro-align': { he: 'יישור לשני הצדדים — כמו עד היום. בפסקה קצרה הרווחים בין המילים גדולים.', en: 'Justified — as before. In a short paragraph the gaps between words are large.' },
  'center@part-intro-align': { he: 'ממורכז — כל שורה באמצע העמוד, ברווחים רגילים.', en: 'Centered — every line in the middle of the page, with normal spaces.' },
  'right@part-intro-align': { he: 'צמוד לימין — השורות מתחילות מימין, ברווחים רגילים.', en: 'Right-aligned — lines start at the right, with normal spaces.' },
  'off@residual-balance-mode': { he: 'כבוי — הידוק ואז דחיפה, בלי איזון ובלי אבחון.', en: 'Off — tighten then push, without the new balance and diagnostic.' },
  // page-size
  'A4': { he: '210×297 מ״מ — התקן; ברירת המחדל של הפרויקט.', en: '210×297 mm — the standard; the project default.' },
  'A5': { he: '148×210 מ״מ — ספר כיס; מוגדר כמגבלה בפרופיל IMUD.', en: '148×210 mm — pocket book; limited under the IMUD profile.' },
  '16x16': { he: 'ריבוע 16×16 ס״מ.', en: '16×16 cm square.' },
  'custom@page-size': { he: 'גודל מותאם אישית (מוגדר כמגבלה בפרופיל IMUD).', en: 'Custom size (limited under the IMUD profile).' },
  '17x24': { he: '170×240 מ״מ — A4 שהוקטן באופן אחיד (כולל הגופן) לפורמט ספר מסחרי; TrimBox 170×240.', en: '170×240 mm — A4 uniformly scaled down (font included) to a commercial book format; TrimBox 170×240.' },
  // קווים ומפרידים
  'none': { he: 'ללא — הרכיב אינו מוצג.', en: 'None — the element is not drawn.' },
  'thin': { he: 'קו דק אחיד.', en: 'A single thin line.' },
  'dashed': { he: 'קו מקווקו.', en: 'A dashed line.' },
  'double': { he: 'קו כפול (שני קווים מקבילים).', en: 'A double rule (two parallel lines).' },
  // page-num-format
  'hebrew': { he: 'אותיות עבריות — א, ב, ג…', en: 'Hebrew letters — Alef, Bet, Gimel…' },
  'decimal': { he: 'ספרות 1, 2, 3…', en: 'Arabic numerals 1, 2, 3…' },
  'daf-hebrew': { he: 'מספור דף־עברי (א מול ב באותו הגיליון, כמסורת הש״ס).', en: 'Talmudic leaf numbering (Alef/Bet share one folio, as in the Talmud).' },
  'gematria': { he: 'גימטריה — אותיות בערך מספרי (דף קנ״א וכדומה).', en: 'Gematria — letters as numeric values (page Kaf-Nun-Alef etc.).' },
  'geresh': { he: 'צירוף גרש גרמי (״) אחרי המספר — אופן ספרדי.', en: 'Gershayim (״) after the number — the Sephardic convention.' },
  // page-num-frame
  'circle': { he: 'המספר בתוך עיגול.', en: 'The number inside a circle.' },
  'square': { he: 'המספר בתוך ריבוע.', en: 'The number inside a square.' },
  'parenthesis': { he: 'המספר בתוך סוגריים (12).', en: 'The number in parentheses (12).' },
  'squares': { he: 'המספר בין שני ריבועים קטנים.', en: 'The number between two small squares.' },
  'floral': { he: 'מסגרת מעוטרת בתבנית פרחונית.', en: 'A frame decorated with a floral pattern.' },
  'diamond@page-num-frame': { he: 'המספר בתוך מעוין.', en: 'The number inside a diamond.' },
  // page-num-position
  'bottom-center': { he: 'מרכז השוליים התחתונים.', en: 'Bottom margin, centered.' },
  'outer-left': { he: 'בשוליים החיצוניים, מוכוון לצד שמאל של העמוד.', en: 'Outer margin, anchored to the page’s left side.' },
  'outer-right': { he: 'בשוליים החיצוניים, מוכוון לצד ימין של העמוד.', en: 'Outer margin, anchored to the page’s right side.' },
  'outer': { he: 'בשוליים החיצוניים (צד הנחתת אוטומטי לפי ימין/שמאל של הגיליון).', en: 'Outer margin (side flips automatically with recto/verso).' },
  'top': { he: 'בראש העמוד, במרכז.', en: 'At the top of the page, centered.' },
  'in-header': { he: 'בתוך שורת הכותרת העליונה.', en: 'Inside the running-head line.' },
  // body-last-line-align / header align
  'center': { he: 'מרוכז.', en: 'Centered.' },
  'right': { he: 'מיושר לימין (פתיחת שורה בעברית).', en: 'Right-aligned (line opening in RTL text).' },
  'left': { he: 'מיושר לשמאל.', en: 'Left-aligned.' },
  'stretch': { he: 'מתיחה — השורה האחרונה נפרשת על רוחב הטור (כיישור מלא).', en: 'Stretched — the last line spreads across the column (full justification).' },
  'fill@body-last-line-align': { he: 'מילוי: לשני הצדדים, עם איזון הרווחים בכל הפסקה.', en: 'Fill: both edges, with the spaces balanced across the whole paragraph.' },
  'mirror': { he: 'יישור מראה — מותאם אוטומטית לצד העמוד (ימין/שמאל).', en: 'Mirror — flips automatically with the page side.' },
  // heading modes
  'full-width': { he: 'רוחב מלא — הכותרת פרוסה על פני כל הטורים, מעליהם.', en: 'Full width — the heading spans all columns, above them.' },
  'regular@heading-*-mode': { he: 'רגילה — הכותרת בזרם הטור (לא פורסת טורים).', en: 'Regular — the heading flows inside the column.' },
  'side-note': { he: 'כותרת־צד — הכותרת מוצבת בטור הצדדי (כפרשנות).', en: 'Side-note — the heading is placed in the side column (commentary style).' },
  'new-page': { he: 'עמוד חדש — הכותרת פותחת עמוד חדש (עם שער משנה במידת הצורך).', en: 'New page — the heading starts a fresh page (with a sub title page when needed).' },
  'sub-shaar': { he: 'שער משנה — עמוד שער ייעודי לפני הפרק, בסגנון המקור.', en: 'Sub title page — a dedicated gate page before the chapter, in the source style.' },
  // first-word-mode
  'drop': { he: 'חלון פתיחה — המילה הראשונה מוגדלת ופורשת בראש הפסקה (כמליונית).', en: 'Drop — the first word is enlarged and spans the paragraph opening.' },
  'inline@first-word-mode': { he: 'בשורה — המילה הראשונה מוגדלת בתוך השורה הראשונה.', en: 'Inline — the first word is enlarged within the first line.' },
  'bold': { he: 'הדגשה — המילה הראשונה מודגשת בלבד (1–2 מילים, יישור עליון).', en: 'Bold — only the first word(s) are bolded (1–2 words, cap-aligned).' },
  // index-subjects-headings
  'h3': { he: 'כותרת 3 בלבד.', en: 'Heading 3 only.' },
  'h2-h3': { he: 'כותרות 2 ו-3.', en: 'Headings 2 and 3.' },
  'indent': { he: 'שורה ראשונה מוזחת — השורה הראשונה של כל פסקה נכנסת פנימה, ושאר השורות מלאות.', en: 'First-line indent — the first line of every paragraph is indented; the rest run full width.' },
  // siman-orn / chapter-end / h2-orn
  'pyramid': { he: 'עיטור מדורג בצורת פירמידה.', en: 'A stepped pyramid-shaped ornament.' },
  'lance': { he: 'עיטור חנית מוארך.', en: 'An elongated lance ornament.' },
  'shoshanta': { he: 'עיטור שושנת — פרח מסוגנן.', en: 'A stylized rosette ornament.' },
  'scroll': { he: 'עיטור מגילה מסולסלת.', en: 'A curled scroll ornament.' },
  'image': { he: 'תמונה — נכס גרפי (מבוררי הספרייה או הפניית IMUD).', en: 'Image — a graphic asset (from the library pickers or an IMUD reference).' },
  // siman-orn-position
  'above': { he: 'העיטור מעל הסימן.', en: 'The ornament above the siman.' },
  'sides': { he: 'עיטורים משני צידי הסימן.', en: 'Ornaments on both sides of the siman.' },
  'above-below': { he: 'עיטור מעל ועיטור מתחת לסימן.', en: 'An ornament above and below the siman.' },
  // header sources
  'book-name': { he: 'שם הספר (מהגדרות השער).', en: 'The book title (from the title page settings).' },
  'book-name-rest': { he: 'שם הספר — ההמשך (מילת ההמשך שלא בחצי הראשון).', en: 'Book title — the remainder (not in the first half).' },
  'book-name-split': { he: 'שם הספר מפוצל — חציו בכל צד של הספר.', en: 'Book title split — half on each side of the spread.' },
  'book-name-first-half': { he: 'שם הספר — החצי הראשון (צד ימין של העמוד).', en: 'Book title — first half (right side of the page).' },
  'book-name-second-half': { he: 'שם הספר — החצי השני (צד שמאל של העמוד).', en: 'Book title — second half (left side of the page).' },
  'h1': { he: 'כותרת החלק (H1) האחרונה שלפני העמוד.', en: 'The latest part heading (H1) before the page.' },
  'h2': { he: 'כותרת הפרק (H2) האחרונה שלפני העמוד.', en: 'The latest chapter heading (H2) before the page.' },
  // header-preset
  'two-headings': { he: 'תבנית שתי כותרות — ספר בצד אחד ופרק (H2) בצד שני.', en: 'Two-headings preset — book on one side, chapter (H2) on the other.' },
  'split-title': { he: 'תבנית פיצול — שם הספר מפוצל בין צידי הספר, ופרק במרכז.', en: 'Split preset — the book title split across sides, chapter in the center.' },
  'custom': { he: 'מותאם אישית — מקורות הסלוטים נקבעים ידנית להלן.', en: 'Custom — slot sources are set manually below.' },
  // header-separator-line
  'full@header-long-title': { he: 'כמו שהיא — השם המלא, גם כשהוא נוגע בשם הספר.', en: 'As is — the full title, even when it touches the book name.' },
  'dots@header-long-title': { he: 'מקוצרת, עם שלוש נקודות — «בענין הזכרת שבת...».', en: 'Shortened, with three dots — “Concerning the mention of Shabbat...”.' },
  'vechu@header-long-title': { he: 'מקוצרת, עם «וכו׳» — «בענין הזכרת שבת וכו׳».', en: 'Shortened, with “etc.” — “Concerning the mention of Shabbat etc.”.' },
  'gray': { he: 'קו אפור עדין מתחת לכותרת.', en: 'A subtle gray line under the head.' },
  'black': { he: 'קו שחור מלא מתחת לכותרת.', en: 'A solid black line under the head.' },
  // note-placement-mode
  'footnotes': { he: 'הערות שוליים — בתחתית העמוד שבו הסמן מופיע.', en: 'Footnotes — at the bottom of the page holding the marker.' },
  'endnotes': { he: 'הערות סיום — בסוף הספר (עמודי הערות ייעודיים).', en: 'Endnotes — at the end of the book (dedicated note pages).' },
  'inline': { he: 'בתוך הטקסט — ההערה מוצגת מיד אחרי הסמן (קונטרס).', en: 'Inline — the note appears right after the marker (pamphlet style).' },
  // endnote-scope
  'book@endnote-scope': { he: 'בסוף הספר — עמודי הערות נפרדים, אחרי כל הטקסט.', en: 'End of the book — separate note pages after all the text.' },
  'chapter@endnote-scope': { he: 'בסוף כל פרק — ההערות של הפרק מיד אחרי הטקסט שלו.', en: 'End of each chapter — the chapter’s notes right after its text.' },
  // footnote-marker-style
  'hebrew-geresh': { he: 'אותיות עם גרש (א׳, י״א).', en: 'Hebrew letters with geresh marks (א׳, י״א).' },
  'asterisk': { he: 'כוכביות — *, **, ***…', en: 'Asterisks — *, **, ***…' },
  // footnote-reset-policy
  'continuous@footnote-reset-policy': { he: 'מונה רציף — אין איפוס בכל הספר.', en: 'Continuous — the counter never resets.' },
  'page': { he: 'איפוס בכל עמוד.', en: 'Reset on every page.' },
  'section': { he: 'איפוס בכל חלק (H1).', en: 'Reset on every part (H1).' },
  'part': { he: 'כמו «איפוס בכל חלק» — שתי האפשרויות עושות אותו דבר.', en: 'Same as “Reset on every part” — the two options do the same thing.' },
  'chapter@footnote-reset-policy': { he: 'איפוס בכל פרק — בכל כותרת 2, וכן בכותרת 1 ובהקדמה.', en: 'Reset on every chapter — at each heading 2, and also at a heading 1 and an introduction.' },
  // footnote-separator-rule
  'regular@footnote-separator-rule': { he: 'קו הפרדה רגיל מעל סרגל ההערות.', en: 'A regular separator line above the note bar.' },
  'regular@fn2-separator-rule': { he: 'קו רגיל מעל המערכת השנייה.', en: 'A regular line above the second series.' },
  'circles': { he: 'שרשרת עיגולים קטנים.', en: 'A chain of small circles.' },
  'sparkle': { he: 'קו ניצוצות מנצנץ.', en: 'A sparkled line.' },
  'star': { he: 'קו כוכבים.', en: 'A line of stars.' },
  'diamond': { he: 'שורת מעוינים.', en: 'A row of diamonds.' },
  'symbols-circles': { he: 'סמלים ועיגולים לסירוגין.', en: 'Symbols alternating with circles.' },
  'symbols-diamonds': { he: 'סמלים ומעוינים לסירוגין.', en: 'Symbols alternating with diamonds.' },
  // fn2-position
  'below-notes': { he: 'המקורות מתחת להערות.', en: 'Sources below the notes.' },
  'above-notes': { he: 'המקורות מעל ההערות, סמוך לטקסט.', en: 'Sources above the notes, next to the text.' },
  // fn-layout-mode
  'block': { he: 'בלוק — סרגל ההערות בלוק אחיד מתחת לטקסט.', en: 'Block — the note bar is one uniform block under the text.' },
  'continuous': { he: 'רציף — הערות זורמות ברצף בתחתית העמוד.', en: 'Continuous — notes flow one after another at the bottom.' },
  // fn-placement-mode
  'same-page': { he: 'בעמוד של הסמן — כל הערה נפתחת בעמוד שבו הסמן שלה. הערה ארוכה ממשיכה לעמוד הבא.', en: 'On the marker’s page — every note starts on the page of its marker. A long note continues on the next page.' },
  'body-first': { he: 'טקסט תחילה — ברירת המחדל של RED. כשאין מקום, הערה נפתחת בעמוד שאחרי הסמן.', en: 'Text first — the RED default. When there is no room, a note starts on the page after its marker.' },
  'legacy': { he: 'הערות שלמות — הערה לא נחתכת בין עמודים. הספר מתארך, ובתחתית עמודים נשאר מקום ריק.', en: 'Whole notes — a note is not split between pages. The book gets longer and some pages end with empty space.' },
  // long-footnote-policy
  'split': { he: 'פיצול — הערה ארוכה נחצית בין עמודים.', en: 'Split — a long note is divided across pages.' },
  'move-whole': { he: 'העברה שלמה — הערה ארוכה עוברת כולה לעמוד הבא.', en: 'Move whole — a long note moves entirely to the next page.' },
  'reject-to-body': { he: 'דחייה לגוף — הערה שאינה נכנסת חוזרת לטקסט הראשי (מצב קונטרס).', en: 'Reject to body — a note that does not fit returns to the main text (pamphlet mode).' },
  // balance-chapter-end
  'balance': { he: 'איזון — הטורים בעמוד האחרון של הפרק מתמלאים בגובה שווה.', en: 'Balance — the last page’s columns are equalized in height.' },
  'natural': { he: 'טבעי — הטורים נגמרים כמו שהם, בלי איזון.', en: 'Natural — columns end as-is, without balancing.' },
  // widow-strictness
  'relaxed': { he: 'מקלה — מותרות אלמנות/יתומים כדי לשמר זרימה.', en: 'Relaxed — widows/orphans allowed to keep the flow.' },
  'normal': { he: 'רגילה — אין שורה בודדת בקצה הטור; שתי שורות מותרות.', en: 'Normal — no lone line at a column edge; two lines are allowed.' },
  'strict': { he: 'מחמירה — מעדיפה לפחות שלוש שורות של הפסקה בראש הטור.', en: 'Strict — prefers at least three lines of a paragraph at the top of a column.' },
  // balance-profile
  'current': { he: 'טווחים נוכחיים — המדיניות שנקבעה בשאלון הזה (AQ).', en: 'Current ranges — the policy set in this questionnaire (AQ).' },
  'spec-85-120': { he: 'מפרט 85–120% — טווח יישור מחמיר (85% עד 120% מרוחב המילה).', en: 'Spec 85–120% — a strict justification range.' },
  // h2-orn-scope
  'sign': { he: 'סימן — העיטור מלווה את סימן הפרק בלבד.', en: 'Sign — the ornament accompanies the chapter sign only.' },
  'title': { he: 'כותרת — העיטור מלווה את כותרת H2 בלבד.', en: 'Title — the ornament accompanies the H2 title only.' },
  'both': { he: 'סימן וכותרת — העיטור מלווה את שניהם.', en: 'Both — the ornament accompanies the sign and the title.' },
  // background-page-type
  'regular': { he: 'עמוד טקסט רגיל.', en: 'A regular text page.' },
  'preface-open': { he: 'עמוד פתיחת ההקדמה (H0).', en: 'The foreword (H0) opening page.' },
  'sign-open': { he: 'עמוד פתיחת פרק (H2).', en: 'A chapter (H2) opening page.' },
  // page-bg modes
  'color': { he: 'צבע אחיד (נבחר להלן).', en: 'A solid color (chosen below).' },
  'texture': { he: 'טקסטורה — נכס מרקם חוזר.', en: 'Texture — a repeating texture asset.' },
  // trace-verbosity
  'off': { he: 'כבוי — אין תיעוד מסלול.', en: 'Off — no tracing.' },
  'minimal': { he: 'מזערי — אבני דרך בלבד.', en: 'Minimal — milestones only.' },
  'standard': { he: 'רגיל — שלבי העימוד המרכזיים.', en: 'Standard — the main layout stages.' },
  'full': { he: 'מלא — כל שלב וכל החלטה (קבצים גדולים).', en: 'Full — every stage and decision (large logs).' },
  // apply-mode
  'manual': { he: 'ידני — עימוד רק בלחיצת ⚡ (הברירה הבטוחה).', en: 'Manual — re-typeset only via the ⚡ button (the safe default).' },
  'live-light': { he: 'חי-קל — שינויים קלים (צבע וכדומה) מיושמים מיד ללא עימוד מלא.', en: 'Live-light — light changes (colors etc.) apply immediately without a full re-typeset.' },
  'live-all': { he: 'חי-מלא — כל שינוי מפעיל עימוד אוטומטי (כבד במסמכים גדולים).', en: 'Live-all — every change triggers automatic re-typesetting (heavy on large documents).' },
  // ui-panels-default / editor-startup
  'collapsed': { he: 'מקופלים — המדורים סגורים בעלייה.', en: 'Collapsed — sections closed on startup.' },
  'open': { he: 'פתוחים — המדורים פרוסים בעלייה.', en: 'Open — sections expanded on startup.' },
  'empty': { he: 'ריק — העורך נפתח ריק.', en: 'Empty — the editor opens empty.' },
  'sample': { he: 'מסמך לדוגמה — נטען ומתעמד מיד בעלייה.', en: 'Sample — a test document loads and typesets at startup.' },
  // measure-impl
  'table': { he: 'טבלאות מכוילות — מדידה לפי טבלת רוחבים (מהיר, קירוב).', en: 'Tables — measurement via width tables (fast, approximate).' },
  'font-metrics': { he: 'מדדי גופן — מדידה מטבלאות הגופן עצמו.', en: 'Font metrics — measurement from the font’s own tables.' },
  'shaped': { he: 'מעוצב — מדידת HarfBuzz מלאה (מדויקת ביותר, כולל קירנינג וניקוד).', en: 'Shaped — full HarfBuzz measurement (most accurate, incl. kerning and niqqud).' },
  'fill@footnote-last-line': { he: 'מילוי: השורה האחרונה של ההערות נמתחת עד שני הצדדים, כשאפשר.', en: 'Fill: the last line of the notes reaches both sides when possible.' },
  'right@footnote-last-line': { he: 'ימין: השורה האחרונה נגמרת במקום שבו נגמר הטקסט.', en: 'Right: the last line ends where the text ends.' },
  'aligned@toc-layout': { he: 'מיושר: כל השורות בין שני גבולות, וחלק ארוך נמשך לעמוד הבא.', en: 'Aligned: every line between two fixed edges; a long part continues on the next page.' },
  'stair@toc-layout': { he: 'מדורג: כל רמה מעט פנימה מקודמתה, ורווחים גדולים (הפריסה הקודמת).', en: 'Stepped: each level slightly further in, with large gaps (the previous layout).' },
  'top@side-note-anchor': { he: 'ראש הכותרת מול ראש הפסקה.', en: 'Top of the heading at the top of the paragraph.' },
  'middle@side-note-anchor': { he: 'מרכז הכותרת מול מרכז הפסקה.', en: 'Center of the heading at the center of the paragraph.' },
  'bottom@side-note-anchor': { he: 'תחתית הכותרת מול תחתית הפסקה.', en: 'Bottom of the heading at the bottom of the paragraph.' },
  'line-box@side-note-anchor': { he: 'המיקום הקודם: מעט מעל ראש הפסקה.', en: 'The previous position: slightly above the top of the paragraph.' },
  // side-note-align
  'column': { he: 'לפי הטור — יישור כלפי טור ההערות.', en: 'Column — aligned toward the notes column.' },
  // first-word-length
  '1': { he: 'מילה ראשונה אחת.', en: 'A single first word.' },
  '2': { he: 'שתי המילים הראשונות.', en: 'The first two words.' },
  '1@footnote-columns': { he: 'טור אחד.', en: 'One column.' },
  '2@footnote-columns': { he: 'שני טורים.', en: 'Two columns.' },
  '1@endnote-columns': { he: 'טור אחד.', en: 'One column.' },
  '2@endnote-columns': { he: 'שני טורים.', en: 'Two columns.' },
  // header sources — מקורות נוספים
  'page-num': { he: 'מספר העמוד הנוכחי.', en: 'The current page number.' },
  'first-word': { he: 'המילה הראשונה של הפרק (H2) הנוכחי.', en: 'The first word of the current chapter (H2).' },
  'last-word': { he: 'המילה האחרונה של הפרק (H2) הנוכחי.', en: 'The last word of the current chapter (H2).' },
  'first-last-words': { he: 'המילה הראשונה והאחרונה של הפרק (בסגנון «מ־עד»).', en: 'The first and last words of the chapter (an “from…to” style).' },
  'place-range': { he: 'טווח המקום בעמוד, לפי הכותרות ותחילת הפסקאות: «דף ב ע"א – ע"ב», «סימן לז, סעיפים ב – ד».', en: 'The range of places on the page, from headings and paragraph openings: daf and amud, or siman and seif.' },
  'dibur-range': { he: 'הדיבור הראשון והאחרון שמתחילים בעמוד. בעמוד בלי דיבור חדש מופיע הדיבור הנמשך. דורש סימון או זיהוי של דיבור־המתחיל.', en: 'The first and last opening quotes that start on the page, or the one that continues into it. Needs marked or detected opening quotes.' }
};

module.exports = { EN_LABELS, PANEL_CONTEXT, OPT_HELP };

// ---------------------------------------------------------------------------
// 4) הסברים ייעודיים להגדרות מפתח (what = שורת פתיחה, body = הסבר נרחב).
//    הגדרות שאינן כאן מקבלות הסבר מתבנית הסוג + הקשר הפאנל (להלן).
// ---------------------------------------------------------------------------
const ID_HELP = {
  // ---- GRID ----
  'page-size': {
    he: { what: 'פורמט הדף של הספר המודפס.', body: 'קובע את רוחב וגובה כל עמוד, את שטח הטורים ואת גודל ה-TrimBox בייצוא ה-PDF. 17x24 הוא A4 שהוקטן באופן אחיד (כולל הגופן) — כך שהעימוד נשאר זהה ורק הסקאלה משתנה. בפרופיל IMUD רק A4 ו-17x24 משפיעים בפועל; A5, 16x16 ו-custom אינם פעילים (מגבלה מוצהרת).' },
    en: { what: 'The printed book’s page format.', body: 'Sets the width and height of every page, the column area, and the TrimBox in the PDF export. 17x24 is a uniformly scaled-down A4 (font included) — the layout stays identical, only the scale changes. Under the IMUD profile only A4 and 17x24 take effect; A5, 16x16 and custom are inert (a declared limitation).' }
  },
  'grid-col-width-pct': {
    he: { what: 'רוחב טור הטקסט כאחוז מרוחב העמוד.', body: 'הטור הוא שטח הטקסט שבתוך השוליים. ערך גבוה — טור רחב ושורות ארוכות; ערך נמוך — טור צר ונוח יותר לקריאה. רוחב שורה מוצלח בעברית הוא בדרך כלל 45–65 תווים; שינוי הערך משפיע על כל שבירות השורות בספר.' },
    en: { what: 'The text column width as a percentage of page width.', body: 'The column is the text area inside the margins. Higher — a wider column and longer lines; lower — a narrower, easier-to-read column. A good Hebrew line holds roughly 45–65 characters; changing this affects every line break in the book.' }
  },
  'grid-margin-side-pct': {
    he: { what: 'רוחב השוליים הצדדיים (פנים וחוץ) כאחוז מהעמוד.', body: 'השוליים מקיפים את הטורים מכל צד. שוליים רחבים מעניקים אוויר ומרווח נשימה לדף; שוליים צרים מגדילים את שטח הטקסט. שימו לב שבספר כרוך שוליים הפנים (צד הכריכה) נראים צרים יותר — אפשר לפצות עם «שולי תפירה».' },
    en: { what: 'The side margins (inner and outer) as a percentage of the page.', body: 'Margins surround the columns on all sides. Wide margins give the page air; narrow margins enlarge the text area. In a bound book the inner (spine) margins appear narrower — compensate with the binding offset.' }
  },
  'grid-gutter-pct': {
    he: { what: 'המרווח בין הטורים בעמוד דו-טורי, כאחוז.', body: 'מרווח גדול מפריד היטב בין הטורים ומונע מהעין «לקפוץ» שורה; מרווח קטן מדי גורם לטורים להיראות מחוברים. כלל אצבע: לפחות פי-1.5 מרוחב רווח המילה.' },
    en: { what: 'The gap between columns on a two-column page, in percent.', body: 'A large gutter cleanly separates the columns so the eye does not skip across; too small a gutter makes columns look merged. Rule of thumb: at least 1.5× the word space.' }
  },
  'grid-block-gap-pct': {
    he: { what: 'המרווח האנכי בין בלוקים (פסקאות, כותרות) בתוך הטור.', body: 'בלוק הוא יחידת תוכן רציפה; המרווח הזה קובע כמה «אוויר» יופרד בין פסקה לפסקה ובין כותרת לטקסט שאחריה, באחוזים מגובה העמוד.' },
    en: { what: 'The vertical gap between blocks (paragraphs, headings) inside the column.', body: 'A block is a continuous content unit; this gap sets how much air separates one paragraph from the next and a heading from its text, in percent of page height.' }
  },
  'margin-top-px': {
    he: { what: 'גובה השוליים העליונים בפיקסלים.', body: 'המרחק מקצה הדף העליון עד תחילת אזור הטקסט. דף עם כותרת עליונה צריך שוליים עליונים שמכילים אותה בנוחיות.' },
    en: { what: 'Top margin height in pixels.', body: 'The distance from the top edge of the page to the start of the text area. A page with running heads needs top margins that comfortably contain them.' }
  },
  'margin-bottom-px': {
    he: { what: 'גובה השוליים התחתונים בפיקסלים.', body: 'המרחק מסוף אזור הטקסט עד קצה הדף התחתון. כאן חי בדרך כלל מספר העמוד; ודאו שהשוליים מספיקים למסגרת/עיגול סביב המספר.' },
    en: { what: 'Bottom margin height in pixels.', body: 'The distance from the end of the text area to the bottom edge. The page number usually lives here; make sure the margins fit a frame or circle around it.' }
  },
  'binding-offset-px': {
    he: { what: 'הוספת רוחב לשוליים הפנימיים (צד הכריכה).', body: 'בספר כרוך חלק מהעמוד «נבלע» בכריכה; ההיסט מרחיב את השוליים בצד התפירה כך שהטקסט לא ייכנס לתפר. טיפוסי: 10–25px לכריכה רגילה.' },
    en: { what: 'Extra width for the inner margins (the spine side).', body: 'In a bound book part of the page is swallowed by the binding; the offset widens the spine-side margin so text does not slip into the gutter. Typical: 10–25 px for standard binding.' }
  },
  'h2-top-offset': {
    he: { what: 'המרחק הקבוע מראש העמוד עד כותרת H2 פותחת.', body: 'כותרת H2 שפותחת עמוד אינה נדבקת לקצה — ההיסט קובע את מקומה. ערך גדול משרה אווירת שער; ערך קטן מצמיד את הכותרת לראש הדף.' },
    en: { what: 'The fixed distance from the top of the page to an opening H2 heading.', body: 'An H2 that opens a page does not hug the edge — this offset sets its position. A large value gives a gate-like feel; a small value pushes the heading toward the top.' }
  },
  'column-divider-style': {
    he: { what: 'הקו המפריד בין הטורים בעמוד דו-טורי.', body: 'קו אנכי בין הטורים מסייע לעין להישאר בטור, בעיקר בטקסט צפוף. «ללא» — הפרדה על בסיס המרווח בלבד (מראה ספרותי קלאסי).' },
    en: { what: 'The divider line between columns on a two-column page.', body: 'A vertical rule between the columns helps the eye stay in its column, especially in dense text. “None” — separation by the gutter alone (the classic literary look).' }
  },
  'page-num-format': {
    he: { what: 'שיטת מספור העמודים (הגיליון).', body: '«עברית» — א, ב, ג (ברירת המחדל); «דף-עברי» — מסורת הש״ס שבה שני עמודי הגיליון חולקים אות ואלף; «גימטריה» — אותיות בערך מספרי לספרים ישנים; «מספרים» — ספרות רגילות.' },
    en: { what: 'The folio (page numbering) scheme.', body: '“Hebrew” — Alef, Bet, Gimel (the default); “daf-hebrew” — the Talmudic leaf convention where the two pages of a leaf share one letter; “gematria” — numeric letter values for classic books; “decimal” — plain numerals.' }
  },
  'gematria-geresh': {
    he: { what: 'צירוף גרשיים למספר גימטרי (א׳, דף קנ״א).', body: 'לפי המסורת הספרדית מספר גימטרי נכתב עם גרש לאחריו (א׳) וגרשיים בסוף מספר רב-ספרתי (קנ״א). «ללא» — אותיות חשופות, כנהוג במהדורות מסוימות.' },
    en: { what: 'Appending geresh/gershayim to a gematria number (Alef, page Kaf-Nun-Alef).', body: 'Per the Sephardic convention a gematria number ends with a geresh (א׳) and a multi-letter number with gershayim (קנ״א). “None” — bare letters, as some editions print.' }
  },
  'page-num-clean-language': {
    he: { what: 'מספר עמוד שאותיותיו יוצרות מילה שאינה נאה נכתב בסדר אחר.', body: '270 נכתב ער (ולא רע), 272 ערב, 275 ערה, 298 רחצ, 304 דש, 344 שדמ, 698 תרחצ ו-744 תשדמ. חל על מספר העמוד, על תוכן העניינים, על המפתחות ועל ההפניות לעמודים. ספר שנשמר לפני שההגדרה נוספה נפתח בלעדיה, כמו שנשמר.' },
    en: { what: 'A page number whose letters spell an unseemly word is written in another order.', body: '270 is written ער (not רע), 272 ערב, 275 ערה, 298 רחצ, 304 דש, 344 שדמ, 698 תרחצ and 744 תשדמ. Applies to the page number, the table of contents, the indexes and page references. A book saved before this setting was added opens without it, as saved.' }
  },
  'page-num-frame': {
    he: { what: 'מסגרת דקורטיבית סביב מספר העמוד.', body: 'מסגרת היא אלמנט עיצובי מסורתי בספרי קודש: עיגול, ריבוע, מעוין או תבנית פרחונית. «ללא» — מספר חשוף, המראה המודרני הנקי.' },
    en: { what: 'A decorative frame around the page number.', body: 'A frame is a traditional design element in sacred books: circle, square, diamond or a floral pattern. “None” — a bare folio, the clean modern look.' }
  },
  'page-num-position': {
    he: { what: 'מקום מספר העמוד בדף.', body: 'המיקום הקלאסי — מרכז השוליים התחתונים. «חיצוני» מציב את המספר בצד החיצוני (מתחלף אוטומטית בין עמוד ימין לשמאל), «חיצוני-שמאל/ימין» קובע צד קבוע, «בכותרת» משלב אותו בכותרת העליונה.' },
    en: { what: 'Where the page number sits on the page.', body: 'The classic spot — bottom margin, centered. “Outer” places it on the outer edge (flipping automatically between recto and verso); “outer-left/right” pins one side; “in-header” integrates it into the running head.' }
  },
  'page-num-initial-value': {
    he: { what: 'מספר הפתיחה של המספור.', body: 'ספרים מסוימים מתחילים את המספור בערך שונה (למשל אחרי שערים שאינם נספרים, או ספר שממשיך סדרה). ערך 1 — התחלה רגילה.' },
    en: { what: 'The first value of the numbering.', body: 'Some books start numbering at a different value (e.g. after uncounted title pages, or a volume continuing a series). 1 — a normal start.' }
  },
  'page-num-font': {
    he: { what: 'הגופן של מספר העמוד; ריק — כגוף הטקסט.', body: 'מספור בגופן נפרד (כמו «ליבורנה מודגש») מעניק לגיליון אופי עיצובי; השארת השדה ריק משתמשת בגופן הגוף לחלוטין.' },
    en: { what: 'The page number font; empty — as the body font.', body: 'A distinct numbering font (such as bold Livorna) gives the folio a design voice; leaving the field empty uses the body font outright.' }
  },
  'page-num-start-idx': {
    he: { what: 'העמוד שממנו מוצג הגיליון (פנימי).', body: 'מסנן תצוגה: עמודים לפני האינדקס הזה לא יציגו מספר גם אם הם נספרים במונה. מיועד בעיקר לבדיקות ולמהדורות מיוחדות.' },
    en: { what: 'The page from which the folio is displayed (internal).', body: 'A display filter: pages before this index show no number even though they advance the counter. Mainly for testing and special editions.' }
  },
  'count-shaar-pages': {
    he: { what: 'האם שער ראשי מקדים את המונה.', body: 'כשמאופשר — עמודי השער הראשי מקדמים את מונה מספר העמוד (בדרך כלל כבוי, כדי שהטקסט יתחיל בעמוד א). שילוב עם «הצגת מספר» קובע אם גם ייראה שם.' },
    en: { what: 'Whether the main title page advances the counter.', body: 'When enabled, main title pages advance the page counter (usually off so the text starts on page Alef). Combined with “show folio” it also becomes visible there.' }
  },
  'odd-start-h0': {
    he: { what: 'ההקדמה (H0) תיפתח תמיד בעמוד אי-זוגי (עמוד ימין).', body: 'פתיחה בעמוד ימין היא המוסכמה לפתיחת חיבור; אם ההקדמה הסתיימה בעמוד אי-זוגי, יוכנס עמוד ריק לפני הפרק הבא. כיבוי — ההקדמה נמשכת מיד בעמוד העוקב.' },
    en: { what: 'The foreword (H0) always opens on an odd (right-hand) page.', body: 'Opening on a recto page is the convention for beginning a work; if the foreword ends on an odd page, a blank page is inserted before the next chapter. Disable — it continues on the very next page.' }
  },
  // ---- TYPO ----
  'body-font': {
    he: { what: 'גופן הגוף — הטקסט הראשי של הספר.', body: 'הגופן הנפוץ ביותר בעמוד; ממנו נגזרים ברירות המחדל של סמני ההערות והכותרות ברמות הנמוכות. הגופן נבחר מהספרייה המוטמעת (439 משפחות, מדידת אמת + הטמעה ב-PDF), מהקטלוג המורחב או מגופנים מקומיים שקלטתם.' },
    en: { what: 'The body font — the book’s main text.', body: 'The most-used font on the page; note markers and low-level headings derive their defaults from it. Pick from the embedded library (439 families, true measurement + PDF embedding), the extended catalog, or locally imported fonts.' }
  },
  'body-font-size-pt': {
    he: { what: 'גודל האותיות של גוף הטקסט בנקודות.', body: 'הבסיס לכל גדלי הנגזרות (הערות, כותרות נמוכות). ספרי קודש נוחים בדרך כלל ב-11–13pt; שינוי הגודל משנה את מספר השורות בעמוד ולכן את כל השבירה.' },
    en: { what: 'The body text letter size in points.', body: 'The base for all derived sizes (notes, low headings). Sacred books are usually comfortable at 11–13 pt; changing it changes lines-per-page and therefore every break.' }
  },
  'body-line-height': {
    he: { what: 'יחס גובה השורה לגודל האות.', body: '1.0 — שורות דחוקות; 1.34 (ברירת המחדל) — מרווח נעים לקריאת טקסט מנוקד; מעל 1.5 — שורות מאווררות לטקסט כבד. הערך משפיע על צפיפות העמוד כולו.' },
    en: { what: 'The line height ratio to the font size.', body: '1.0 — cramped lines; 1.34 (the default) — comfortable leading for vowelized text; above 1.5 — airy lines for heavy text. Affects the density of the whole page.' }
  },
  'paren-style-scale': {
    he: { what: 'הקטנה/הגדלה של גוף הטקסט שבתוך סוגריים.', body: 'הערות וביאורים בתוך סוגריים נהוג להדפיס בגוף קטן מעט (0.83 = כ-17% קטן יותר); 1.0 — אותו גודל.' },
    en: { what: 'Scaling of the text inside parentheses.', body: 'Notes and glosses in parentheses are conventionally set slightly smaller (0.83 = about 17% smaller); 1.0 — the same size.' }
  },
  'paren-font': {
    he: { what: 'גופן ייעודי לטקסט שבסוגריים; ריק — כגוף.', body: 'מאפשר להדפיס את הביאורים בסוגריים בגופן שונה (למשל גופן «ביאור» קליל) בלי לגעת בגוף הראשי. ריק — ירושה מלאה מגוף הטקסט.' },
    en: { what: 'A dedicated font for parenthesized text; empty — as body.', body: 'Lets you set glosses in parentheses in a different (often lighter) font without touching the main body. Empty — full inheritance from the body font.' }
  },
  'first-word-mode': {
    he: { what: 'איך נפתחת כל פסקה.', body: '«חלון פתיחה» — המילה הראשונה מוגדלת ופורשת בראש הפסקה (סגנון ספרי הוצאה תורניים); «בשורה» — מוגדלת בתוך השורה הראשונה; «הדגשה» — הדגשה בלבד; «שורה ראשונה מוזחת» — המילה רגילה והשורה הראשונה נכנסת פנימה; «ללא» — פסקה רגילה. האורך והסף נשלטים בהגדרות הבאות.' },
    en: { what: 'Styling of the first word of every paragraph.', body: '“Drop” — the first word is enlarged and spans the paragraph opening (the Torah-publishing style); “Inline” — enlarged within the first line; “Bold” — bolded only; “First-line indent” — plain word, indented first line; “None” — a regular paragraph. Length and threshold are controlled by the next settings.' }
  },
  'first-word-length': {
    he: { what: 'כמה מילים ייכללו בעיצוב המילה הראשונה.', body: '1 — מילה יחידה (הקלאסי); 2 — שתי המילים הראשונות (מתאים לביטויים קצרים). רלוונטי בעיקר למצבי «בשורה» ו«הדגשה».' },
    en: { what: 'How many words are included in the first-word styling.', body: '1 — a single word (the classic); 2 — the first two words (suits short phrases). Relevant mainly to the “Inline” and “Bold” modes.' }
  },
  'first-word-threshold-lines': {
    he: { what: 'סף מזערי של שורות בפסקה כדי שייפתח חלון.', body: 'פסקה קצרה מהסף לא תקבל מילה ראשונה מעוצבת — חלון בפסקה קצרה נראה כבד ומיותר. 4 שורות (ברירת המחדל) — איזון נוח בין יוקרה לרזרבה.' },
    en: { what: 'The minimum paragraph length (in lines) to open a window.', body: 'A paragraph shorter than the threshold gets no styled first word — a window in a short paragraph looks heavy and gratuitous. 4 lines (the default) balances grandeur and restraint.' }
  },
  'fn2-enabled': {
    he: { what: 'שתי מערכות הערות בתחתית אותו עמוד: ההערות, ובנפרד מהן המקורות.', body: 'הערה שנפתחת במילת הפתיחה, למשל «[מקור: שבת לא ע"א]», עוברת למערכת השנייה. לכל מערכת מספור, סימון, גופן וקו משלה. אם אין מקום לשתיהן, המערכת הקצרה בעמוד נשארת והארוכה נמשכת בעמוד הבא. פועל כשההערות בתחתית העמוד.' },
    en: { what: 'Two note series at the foot of the same page: the notes, and the sources apart from them.', body: 'A note that opens with the opening word, such as “[מקור: …]”, moves to the second series. Each series has its own numbering, marker, font and rule. When both do not fit, the shorter one on the page stays and the longer one continues on the next page. Works when the notes are footnotes.' }
  },
  'fn2-prefix': {
    he: { what: 'המילה שבתחילת ההערה שמעבירה אותה למערכת השנייה.', body: 'המילה עצמה אינה מודפסת. ברירת המחדל: «מקור:».' },
    en: { what: 'The word at the start of a note that moves it to the second series.', body: 'The word itself is not printed. Default: “מקור:”.' }
  },
  'fn2-marker-style': {
    he: { what: 'צורת המספור של המערכת השנייה.', body: 'כדאי לבחור סימון שונה מזה של ההערות, כדי שהקורא ידע לאיזו מערכת לפנות. אם שני הסימונים זהים, האיפוס לפי עמוד אינו פועל.' },
    en: { what: 'The numbering style of the second series.', body: 'Choose a style different from the notes, so the reader knows which series to look in. When both are the same, the per-page reset does not apply.' }
  },
  'fn2-run-on': {
    he: { what: 'כל מקור נכתב בהמשך לקודמו, ולא בשורה חדשה.', body: 'חוסך מקום כשיש מקורות רבים וקצרים. אינו משנה את המערכת הראשונה.' },
    en: { what: 'Every source continues on the line of the previous one.', body: 'Saves room when there are many short sources. The first series is not affected.' }
  },
  'fn2-position': {
    he: { what: 'המערכת השנייה מתחת להערות או מעליהן.', body: 'בספרים רבים המקורות נמצאים מיד מתחת לטקסט, וההערות מתחתיהם.' },
    en: { what: 'The second series below or above the notes.', body: 'In many books the sources come right under the text and the notes below them.' }
  },
  'ornaments-as-font': {
    he: { what: 'העיטורים והמפרידים נכתבים כתווים בגופן אחד, ולא כציורי SVG.', body: 'קובץ ה-PDF קטן יותר והעיטורים חדים בכל הגדלה. המראה והמקום אינם משתנים. שערים שיש בהם גוונים או מעברי צבע נשארים SVG. הגופן הוא הקובץ ornaments.ttf שבתיקיית התוכנה, ואפשר להתקין אותו ולהשתמש בעיטורים גם ב-Word.' },
    en: { what: 'Ornaments and dividers are set as characters of one font instead of SVG drawings.', body: 'Smaller PDFs and crisp ornaments at any zoom; look and position do not change. Title pages with tints or gradients stay SVG. The font is ornaments.ttf in the program folder; install it to use the ornaments in Word as well.' }
  },
  'toc-general-style': {
    he: { what: 'המראה של עמודי התוכן הכללי.', body: 'הגופנים והגדלים נלקחים מהגדרות התוכן לכל רמה. בסגנון «מקורי» הסעיפים נכתבים ברצף; בשאר הסגנונות כל כותרת בשורה משלה, ולכן מספר עמודי התוכן עשוי להשתנות.' },
    en: { what: 'The look of the general contents pages.', body: 'Fonts and sizes come from the per-level contents settings. In the original style sections run on; in the others every heading has its own line, so the number of contents pages may change.' }
  },
  'toc-detail-style': {
    he: { what: 'המראה של עמודי התוכן המפורט.', body: 'אותם סגנונות כמו בתוכן הכללי, ואפשר לבחור סגנון אחר לכל אחד מהם.' },
    en: { what: 'The look of the detailed contents pages.', body: 'The same styles as the general contents; each can use a different one.' }
  },
  'toc-extended-enabled': {
    he: { what: 'תוכן עניינים נוסף, שבו מתחת לכל סימן מודפס תקציר קצר.', body: 'התקצירים נכתבים ומאושרים בעורך, בכפתור «תקצירים לתוכן». תקציר שלא אושר אינו מודפס, וסימן בלי תקציר מופיע עם שמו בלבד. התוכן נכנס אחרי התוכן הכללי.' },
    en: { what: 'An additional table of contents with a short summary under every siman.', body: 'Summaries are written and approved in the editor, with the "Contents summaries" button. Unapproved summaries are not printed; a siman without one shows its title only. Placed after the general contents.' }
  },
  'toc-summary-size-pt': {
    he: { what: 'גודל האותיות של התקציר בתוכן המורחב.', body: 'התקציר מודפס בגופן של גוף הספר.' },
    en: { what: 'Type size of the summaries in the extended contents.', body: 'Summaries are set in the body font.' }
  },
  'index-sources-enabled': {
    he: { what: 'רשימת מראי המקומות שבספר, עם העמוד שבו כל אחד נזכר.', body: 'תנ״ך, משנה, תלמוד בבלי, רמב״ם ושולחן ערוך, בסדר הספרים. המפתח נבנה מתוך הטקסט וההערות: הפניה בסוגריים, הערה שנפתחת ב«מקור:», או הפניה שלפניה כתוב «מסכת». הפניה שאפשר להבין בשני אופנים, כמו «(נו:)» בלי שם מסכת או «(ברכות ב, א)», אינה נרשמת, כדי שלא ייכנס מקור שגוי. כדאי לעבור על המפתח לפני הדפסה.' },
    en: { what: 'Every source cited in the book, with the page it appears on.', body: 'Tanakh, Mishnah, Babylonian Talmud, Rambam and Shulchan Aruch, in the order of those works. Built from the text and the notes: a reference in parentheses, a note that opens with the source word, or one introduced by the word tractate. A reference that can be read two ways is left out rather than guessed. Review the index before printing.' }
  },
  'index-subjects-enabled': {
    he: { what: 'רשימת נושאים לפי א״ב, עם מספרי עמודים.', body: 'נבנה מכותרות הספר ומן הערכים שנרשמו בשדה «ערכים לחיפוש בטקסט». מספרי העמודים מתעדכנים בכל עימוד.' },
    en: { what: 'An alphabetical list of subjects with page numbers.', body: 'Built from the headings and from the terms listed in the terms field. Page numbers update on every typesetting run.' }
  },
  'index-subjects-headings': {
    he: { what: 'אילו כותרות נכנסות למפתח העניינים.', body: 'מספור בראש הכותרת, כמו «סימן ה -» או «א.», אינו נכלל, כדי שהסדר יהיה לפי הנושא.' },
    en: { what: 'Which headings enter the subject index.', body: 'Numbering at the start of a heading is dropped, so entries sort by subject.' }
  },
  'index-subjects-terms': {
    he: { what: 'הערכים שיחופשו בטקסט, אחד בכל שורה.', body: 'צורות נוספות של אותו ערך נרשמות אחרי סימן שווה: מוקצה = מוקצות, המוקצים. אותיות שימוש בראש המילה (ו, ה, ב, כ, ל, מ, ש, ד) מזוהות לבד.' },
    en: { what: 'Terms to look for in the text, one per line.', body: 'Add other forms after an equals sign. Common Hebrew prefixes are recognised automatically.' }
  },
  'index-columns': {
    he: { what: 'מספר הטורים בעמודי המפתחות.', body: '2 מתאים לרוב הספרים. 3 חוסך עמודים במפתח מקורות; 1 מתאים לערכים ארוכים.' },
    en: { what: 'Number of columns on index pages.', body: '2 suits most books. 3 saves pages in a source index; 1 suits long entries.' }
  },
  'index-size-pt': {
    he: { what: 'גודל האות במפתחות.', body: 'שמות הספרים ואותיות הא״ב גדולים ממנו במעט.' },
    en: { what: 'Type size in the indexes.', body: 'Book names and alphabet letters are slightly larger.' }
  },
  'index-font': {
    he: { what: 'גופן הערכים ומספרי העמודים במפתחות.', body: 'ריק — כמו רמה 3 בתוכן העניינים.' },
    en: { what: 'Font of entries and page numbers in the indexes.', body: 'Empty — as level 3 in the table of contents.' }
  },
  'first-line-indent-em': {
    he: { what: 'כמה השורה הראשונה נכנסת פנימה, ביחס לגודל האות.', body: 'פועל רק כשאופן פתיחת הפסקה הוא «שורה ראשונה מוזחת». 1 — כניסה ברוחב אות אחת בערך; 2 — כניסה כפולה. חל על כל פסקה, גם קצרה.' },
    en: { what: 'How far the first line is indented, relative to the type size.', body: 'Applies only when paragraph opening is “First-line indent”. 1 — about one em; 2 — twice that. Applies to every paragraph, short ones included.' }
  },
  'first-word-size-em': {
    he: { what: 'גודל המילה הראשונה ביחידות em (יחס לגוף).', body: '1.5em — הגדלה קלאסית של 50%; ערכים גבוהים משווים לפסקה פתיחה דרמטית (בעיקר במצב «חלון פתיחה»).' },
    en: { what: 'The first word size in em units (relative to the body).', body: '1.5em — the classic 50% enlargement; higher values give the paragraph opening a dramatic feel (mainly in “Drop” mode).' }
  },
  'dh-marks': {
    he: { what: 'סימון אחד לכל דיבור המתחיל, לעיצוב ולכותרת העליונה.', body: 'מקיפים את הדיבור בטקסט בסימנים שנבחרו, למשל {מאימתי קורין}. הסימנים עצמם אינם מודפסים. הדיבור מקבל את הגופן, הצבע, ההדגשה והרווח שנקבעו כאן, ומופיע בטווח הדיבורים שבכותרת העליונה.' },
    en: { what: 'One mark for every opening quote, for styling and for the running header.', body: 'Wrap the quote in the text with the chosen marks, for example {quote}. The marks are not printed. The quote gets the font, color, bold and space set here, and appears in the quote range in the running header.' }
  },
  'dh-gap-em': {
    he: { what: 'רווח נוסף בין דיבור המתחיל לבין הפירוש.', body: 'הרווח נלקח משאר הרווחים באותה שורה, ולכן שבירת השורות והעמודים אינה משתנה. בשורה צפופה הרווח קטן יותר.' },
    en: { what: 'Extra space between the opening quote and the commentary.', body: 'The space is taken from the other spaces in the same line, so line and page breaks do not change. In a tight line the extra space is smaller.' }
  },
  'dh-auto-detect': {
    he: { what: 'זיהוי אוטומטי של «דיבור המתחיל» (פתיחת פסקה מסורתית).', body: 'בספרות הקודש פותחים פסקאות בנוסח «ר׳ פלוני אומר», «שאלה…» וכדומה; הזיהוי מסמן אותם אוטומטית ומעצבם בגופן/צבע ייעודיים במקום לסמן ידנית בתחביר.' },
    en: { what: 'Automatic detection of the “dibur hamatchil” (traditional paragraph opener).', body: 'Sacred literature opens paragraphs with formulas like “Rabbi X says”, “Question…”; detection marks them automatically and styles them with the dedicated font/color instead of manual markup.' }
  },
  'body-last-line-align': {
    he: { what: 'יישור השורה האחרונה בפסקה.', body: 'בטקסט מיושר השורה האחרונה נשארת חופשית: «מרכז» — אופן מסורתי בספרי קודש (כמו סיום פסוק); «ימין» — פתיחה רגילה; «מתיחה» — השורה נפרשת על כל הטור, גם אם נשארה בה מילה אחת; «מילוי» — הרווחים בכל הפסקה משתנים מעט, כך שהשורה האחרונה מתמלאת או נבלעת בשורות שלפניה. פסקה שאי אפשר למלא בלי רווחים מוגזמים נשארת ממורכזת.' },
    en: { what: 'Alignment of the last line in a paragraph.', body: 'In justified text the last line stays free: “center” — the traditional sacred-book ending (like a verse end); “right” — the normal opening; “stretch” — the line spreads across the column even if one word is left; “fill” — the spaces of the whole paragraph change slightly, so the last line is filled or absorbed by the lines before it. A paragraph that cannot be filled without excessive spaces stays centered.' }
  },
  'side-note-anchor': {
    he: { what: 'מול איזה חלק של הפסקה עומדת כותרת הצד.', body: 'המדידה היא לפי האותיות: ראש האותיות הרגילות בשורה הראשונה (גם כשהמילה הראשונה מוגדלת) ותחתית השורה האחרונה. פסקה שממשיכה לטור או לעמוד הבא נמדדת לפי החלק שבטור שבו היא נפתחת. כותרות שהיו עולות זו על זו מתרחקות, וכותרת שאין לה מקום עד תחתית העמוד עולה מעט.' },
    en: { what: 'Which part of the paragraph the side heading is level with.', body: 'Measured by the letters: the top of the regular letters in the first line (even when the first word is enlarged) and the bottom of the last line. A paragraph that continues in the next column or page is measured by the part in the column where it opens. Headings that would overlap move apart, and a heading with no room before the page bottom moves up a little.' }
  },
  'side-note-offset-mm': {
    he: { what: 'הזזת כותרת הצד מנקודת העיגון, במילימטרים.', body: 'מספר חיובי מוריד את הכותרת, ומספר שלילי מעלה אותה. 0 = בדיוק מול הנקודה שנבחרה.' },
    en: { what: 'Moves the side heading from its anchor point, in millimeters.', body: 'A positive number moves the heading down, a negative number moves it up. 0 = exactly at the chosen point.' }
  },
  'last-line-fill-max-gap': {
    he: { what: 'עד כמה מותר לרווח בין מילים לגדול כדי למלא שורה אחרונה.', body: 'באחוזים מהרווח הרגיל. חל על הגוף כשיישור השורה האחרונה הוא «מילוי», ועל ההערות הרציפות כשהשורה האחרונה שלהן במצב «מילוי». ערך גבוה ממלא יותר פסקאות, והרווחים בהן גדולים יותר. ב-250 מתמלאת בערך מחצית מהפסקאות.' },
    en: { what: 'How far a space between words may grow to fill a last line.', body: 'Percent of the normal space. Applies to the body when the last line alignment is “fill”, and to run-on notes when their last line is set to “fill”. A higher value fills more paragraphs, with wider spaces. At 250 about half of the paragraphs are filled.' }
  },
  'last-line-fill-min-gap': {
    he: { what: 'עד כמה מותר לרווח בין מילים להצטמצם כדי לבלוע שורה אחרונה קצרה.', body: 'באחוזים מהרווח הרגיל, ורק כשיישור השורה האחרונה הוא «מילוי». 100 = בלי לצמצם רווחים.' },
    en: { what: 'How far a space between words may shrink to absorb a short last line.', body: 'Percent of the normal space; used only when the last line alignment is “fill”. 100 = never shrink.' }
  },
  'last-line-fill-fallback': {
    he: { what: 'מה עושים בשורה אחרונה שאי אפשר למלא.', body: 'בפסקה קצרה, או כשנשארו מעט מילים, אין דרך למלא את השורה בלי רווחים מוגזמים. השורה נשארת אז ממורכזת או צמודה לימין.' },
    en: { what: 'What happens to a last line that cannot be filled.', body: 'In a short paragraph, or when few words are left, the line cannot be filled without excessive spaces. It then stays centered or right-aligned.' }
  },
  'no-break-phrases': {
    he: { what: 'שתי מילים שהן ביטוי אחד אינן נפרדות בסוף שורה.', body: 'חל על תואר ושם («רבי עקיבא», «רב אשי», «מרן הב״י»), על מראה מקום ומספרו («סימן לז», «סעיף ג», «ס״ק ה», «דף כ״ב», «פרק ד», «עמוד קכ״ג») ועל דף ועמוד («כ״ב ע״א»), בגוף הספר, בכותרות ובהערות. הרווח שבתוך הביטוי נשאר רווח רגיל. העימוד משתנה מעט: שורות נשברות במקום אחר, ולעיתים פסקה מתארכת בשורה.' },
    en: { what: 'Two words that form one phrase are not separated at the end of a line.', body: 'Applies to a title and a name (“Rabbi Akiva”), to a reference and its number (“Siman 37”, “Se’if 3”, “Daf 22”, “Perek 4”) and to a daf and its side (“22a”), in the body, the headings and the notes. The space inside the phrase stays a normal space. The layout changes slightly: lines break elsewhere, and a paragraph may gain a line.' }
  },
  'part-intro-align': {
    he: { what: 'יישור הטקסט שבא אחרי כותרת 1 ולפני כותרת 2 הראשונה.', body: 'הטקסט הזה עומד בעמוד פתיחת החלק, בטור אחד רחב. ביישור לשני הצדדים, פסקה קצרה נפרשת על כל הרוחב עם רווחים גדולים בין המילים. ממורכז או צמוד לימין שומרים על רווחים רגילים. לא חל על ההקדמה שאחרי כותרת 0.' },
    en: { what: 'Alignment of the text after Heading 1 and before the first Heading 2.', body: 'This text stands on the part-opening page, in one wide column. Justified, a short paragraph spreads across the full width with large gaps. Centered or right-aligned keep normal spaces. Does not apply to the preface after Heading 0.' }
  },
  'keep-gershayim': {
    he: { what: 'גרשיים בטקסט («ס״ק», «כ״ב») נדפסים כמו שנכתבו.', body: 'כבוי: כל גרשיים מוחלפים בגרש אחד (ס׳ק), כמו בעימוד הקודם. דלוק: הגרשיים נשמרים. הגופן צריך להכיל את התו ״; אם אינו מכיל, התו נדפס מגופן אחר.' },
    en: { what: 'Gershayim in the text (“ס״ק”) are printed as written.', body: 'Off: every gershayim is replaced with a single geresh, as before. On: gershayim are kept. The font needs the ״ character; if it lacks it, the character is printed from another font.' }
  },
  'shaar-dash-keep': {
    he: { what: 'מקף שעומד לבדו בשער («חלק א - הלכות») אינו פותח שורה.', body: 'כשטקסט בשער נשבר לשתי שורות במקום של מקף, המקף נשאר בסוף השורה הראשונה והמילה שלפניו יורדת איתו. כבוי: השבירה הקודמת, שבה המקף עלול לפתוח את השורה השנייה.' },
    en: { what: 'A stand-alone dash on a title page (“Part 1 - Laws”) never starts a line.', body: 'When title-page text breaks at a dash, the dash stays at the end of the first line and the word before it moves down with it. Off: the previous breaking, where the dash may start the second line.' }
  },
  // ---- HEADINGS (דוגמאות מפתח; שאר הרמות בתבנית) ----
  'heading-0-mode': {
    he: { what: 'אופן הצגת ההקדמה (כותרת 0).', body: 'ההקדמה נפתחת בעמוד משלה («עמוד חדש», ברירת המחדל) עם כותרת גדולה; «רוחב מלא» — בראש העמוד מעל הטורים; «רגילה» — בזרם הטור.' },
    en: { what: 'How the foreword (heading 0) is presented.', body: 'The foreword opens on its own page (“new page”, the default) with a large title; “full width” — at the top above the columns; “regular” — inside the column flow.' }
  },
  'heading-1-mode': {
    he: { what: 'אופן הצגת כותרת החלק (H1) — בדרך כלל שער משנה.', body: 'H1 מייצג חלק/מסכת בספר; «שער משנה» מעמיד עמוד שער ייעודי לפני החלק (כמקור), «עמוד חדש» — כותרת בלבד בעמוד חדש.' },
    en: { what: 'How the part heading (H1) is presented — usually a sub title page.', body: 'H1 marks a part/tractate of the book; “sub-shaar” erects a dedicated gate page before the part (as in the source), “new page” — just a heading on a fresh page.' }
  },
  'heading-2-mode': {
    he: { what: 'אופן הצגת כותרת הפרק (H2).', body: 'H2 הוא פרק/שער בספר; «עמוד חדש» פותח עמוד לכל פרק, «רגילה» משאירה את הכותרת בזרם, «כותרת-צד» מציבה אותה בטור הצד (סגנון פרשנות). הבחירה קובעת גם איזה רקע-פתיחה יופעל.' },
    en: { what: 'How the chapter heading (H2) is presented.', body: 'H2 is a chapter/gate of the book; “new page” opens a page per chapter, “regular” keeps the heading in the flow, “side-note” places it in the side column (commentary style). The choice also selects which opening background applies.' }
  },
  'heading-7-mode': {
    he: { what: 'אופן הצגת כותרת 7 — הדרגה העדינה ביותר.', body: 'H7 משמש בדרך כלל להערות-צד וכותרות משנה זעירות; «כותרת-צד» (ברירת המחדל) מציבה אותה בטור הצד לצד הטקסט שהיא חלה עליו.' },
    en: { what: 'How heading 7 — the finest level — is presented.', body: 'H7 usually serves side-notes and tiny sub-headings; “side-note” (the default) places it in the side column next to the text it governs.' }
  },
  'siman-enabled': {
    he: { what: 'מספור «סימן» אוטומטי מעל כל H2.', body: 'כמסורת הש״ס והפוסקים, מעל כל פרק מוצב מספר סימן (א, ב, ג…) בגוף מוגדל ומעוטר. האיפוס, הגופן, הגודל והעיטור נשלטים בהגדרות הסימן שלהלן.' },
    en: { what: 'Automatic “Siman” numbering above every H2.', body: 'As in the Talmud and the codifiers, each chapter carries a siman number (Alef, Bet, Gimel…) in an enlarged, ornamented setting. Reset, font, size and ornament are controlled by the siman settings below.' }
  },
  'siman-reset-on-part': {
    he: { what: 'איפוס מונה הסימנים בתחילת כל חלק (H1).', body: 'כשפעיל — כל חלק מתחיל את הסימנים מחדש (א, ב, ג); כשכבוי — הסימנים נספרים ברצף לאורך הספר כולו.' },
    en: { what: 'Reset the siman counter at every part (H1).', body: 'On — each part restarts the simanim (Alef, Bet, Gimel); off — they run continuously through the whole book.' }
  },
  // ---- HEADERS ----
  'header-enabled': {
    he: { what: 'הפעלת הכותרות העליונות (running heads) בכל הספר.', body: 'השורה הרצה בראש העמוד מציגה את שם הספר והפרק ומסייעת לניווט. כיבוי — ראש עמוד נקי לחלוטין (מקובל בקונטרסים ובהפצות פנימיות).' },
    en: { what: 'Enable running heads across the whole book.', body: 'The line at the top of the page carries the book and chapter titles and aids navigation. Disable — a completely clean head (common in pamphlets and internal distributions).' }
  },
  'header-preset': {
    he: { what: 'תבנית מוכנה לחלוקת הכותרות העליונות.', body: '«שתי כותרות» — שם הספר בצד אחד ושם הפרק בשני; «פיצול» — שם הספר מפוצל בין שני צידי העמודים והפרק במרכז (סגנון המקור); «מותאם» — שליטה ידנית מלאה בכל סלוט.' },
    en: { what: 'A ready-made running-head arrangement.', body: '“Two headings” — book title on one side, chapter on the other; “Split” — the book title split across the two page sides with the chapter centered (the source style); “Custom” — full manual control of every slot.' }
  },
  'header-verso-same-as-recto': {
    he: { what: 'הכותרת בעמוד שמאל (verso) תהיה זהה לעמוד ימין (recto).', body: 'כשמאופשר — אין צורך להגדיר את ששת הסלוטים של העמוד השמאלי; הם משוכפלים מהעמוד הימני. שימו לב: תבניות מראה (יישור «מראה») עדיין יתהפכו צדדית.' },
    en: { what: 'The verso (left page) head mirrors the recto (right page).', body: 'Enabled — no need to configure the verso’s six slots; they mirror the recto. Note: mirror alignment still flips sides.' }
  },
  'split-book-title': {
    he: { what: 'פיצול שם הספר בין שני צידי העמודים.', body: 'סגנון מסורתי: חציו הראשון של השם בצד אחד והחצי השני בצד שכנגו, כך שהשם השלם «נקרא» לאורך התפר. משלים את תבנית «פיצול».' },
    en: { what: 'Splitting the book title across the two page sides.', body: 'A traditional style: the title’s first half on one side, the second on the opposite, so the full title reads across the gutter. Complements the “Split” preset.' }
  },
  'header-separator-line': {
    he: { what: 'קו הפרדה מתחת לכותרת העליונה.', body: 'קו עדין (אפור) או מלא (שחור) מפריד בין הכותרת לגוף העמוד; «ללא» — הפרדה על בסיס ריווח בלבד.' },
    en: { what: 'A separator line under the running head.', body: 'A subtle (gray) or solid (black) rule separates the head from the body; “None” — separation by spacing alone.' }
  },
  'header-long-title': {
    he: { what: 'מה עושים בשם פרק או סימן ארוך מדי לכותרת העליונה.', body: 'שם ארוך עלול לגעת בשם הספר שבצדדים או לצאת משטח הטקסט. «מקוצרת» — השם מתקצר מילה אחר מילה, רק בעמודים שבהם הוא ארוך מדי, ומסתיים בשלוש נקודות או ב«וכו׳». אין חותכים בתוך ביטוי («רבינו תם», «סימן לז»), אחרי מילת יחס או בתוך סוגריים. הכותרת בגוף הספר ובתוכן העניינים אינה משתנה.' },
    en: { what: 'What to do with a chapter or siman title too long for the running head.', body: 'A long title may touch the book name on the sides or run outside the text area. “Shortened” — the title is cut word by word, only on pages where it is too long, and ends with three dots or with “vechu’” (etc.). It is never cut inside a phrase, after a preposition or inside brackets. The heading in the body and in the table of contents does not change.' }
  },
  'header-opening-dedicated': {
    he: { what: 'כותרת ייעודית לעמודי פתיחה של פרקים.', body: 'בעמוד פתיחת פרק מקובל לשנות את הכותרת (למשל שם הפרק החדש בלבד, או השמטתה). הגדרות מקורות הפתיחה מופיעות רק כשהאפשרות פעילה.' },
    en: { what: 'A dedicated head for chapter opening pages.', body: 'On a chapter opening page it is customary to alter the head (e.g. only the new chapter’s name, or none). The opening-source settings appear only when this is enabled.' }
  },
  // ---- NOTES ----
  'note-placement-mode': {
    he: { what: 'לאן ההערות מוצבות בספר — ההגדרה המרכזית של מערכת ההערות.', body: '«הערות שוליים» — בתחתית כל עמוד (סגנון ש״ס/מקראות); «הערות סיום» — בסוף הספר עם עמודים ייעודיים; «בתוך הטקסט» — מיד אחרי הסמן (קונטרסים). במצב הערות-סיום תחביר הסוגריים נדחה לעברית וההערות נאספות לקטע הסיום; במצב שוליים ההערה נפרסת כסרגל בתחתית העמוד.' },
    en: { what: 'Where notes are placed — the notes system’s master setting.', body: '“Footnotes” — at the bottom of each page (Talmud/Mikraot style); “Endnotes” — at the book’s end on dedicated pages; “Inline” — right after the marker (pamphlet style). In endnote mode parenthesized syntax is deferred and notes collect into the closing section; in footnote mode each note spreads as a bar at the page bottom.' }
  },
  'footnote-marker-style': {
    he: { what: 'סגנון סמן ההערה בגוף וברשימה.', body: '«עברית» (א, ב, ג) הוא המקובל בספרי קודש; «סוגריים-עברית» מקטין את נוכחות הסמן; «כוכבית» ו«מספרים» מתאימים לפרויקטים אקדמיים.' },
    en: { what: 'The note marker style in body and list.', body: '“Hebrew” (Alef, Bet, Gimel) is the convention in sacred books; “Hebrew-parenthesis” tones the marker down; “Asterisk” and “Decimal” suit academic projects.' }
  },
  'footnote-reset-policy': {
    he: { what: 'מתי מונה ההערות מתאפס.', body: 'ברירת המחדל — ההערות נספרות מחדש בכל חלק (H1), ולא בכל סימן; «בכל פרק» — ההערות נספרות מחדש בכל סימן (כותרת 2), וזה מתאים במיוחד להערות סיום שנדפסות בסוף כל פרק; «בכל עמוד» — המספרים נשארים נמוכים; «מונה רציף» — מספור אחד לכל הספר.' },
    en: { what: 'When the note counter resets.', body: 'By default notes renumber at every part (H1), not at every siman; “every chapter” renumbers at every siman (heading 2), which suits end notes printed at the end of each chapter; “every page” keeps the numbers small; “continuous” uses one counter for the whole book.' }
  },
  'footnote-columns': {
    he: { what: 'מספר הטורים בסרגל הערות השוליים.', body: 'טור אחד — קריא ופשוט; שני טורים — מאוורר יותר וחוסך גובה בעמודים עמוסי הערות (סגנון מקראות גדולות).' },
    en: { what: 'The number of columns in the footnote bar.', body: 'One column — readable and simple; two columns — airier and saves height on note-heavy pages (large Mikraot style).' }
  },
  'footnote-separator-rule': {
    he: { what: 'הקו/התבנית שמפרידה בין גוף העמוד לסרגל ההערות.', body: 'מלבד הקו הרגיל יש תבניות מסורתיות (שרשרת עיגולים, שושנות, מעוינים). «ללא» — הסרגל נפתח ישר בריווח.' },
    en: { what: 'The rule/pattern separating the page body from the note bar.', body: 'Beyond the plain rule there are traditional patterns (circle chains, rosettes, diamonds). “None” — the bar starts straight at a gap.' }
  },
  'pdf-note-links': {
    he: { what: 'קישורים פעילים בין סמן ההערה בגוף להערה ברשימה (PDF).', body: 'בייצוא ה-PDF הלחיצה על הסמן קופצת להערה וחזרה — נוח ביותר לקריאה דיגיטלית. הקישורים נוצרים כעוגנים פנימיים; אין השפעה על הדפוס.' },
    en: { what: 'Live links between the body marker and its note (PDF).', body: 'In the PDF export clicking the marker jumps to the note and back — ideal for digital reading. The links are internal anchors; printing is unaffected.' }
  },
  'footnote-run-on': {
    he: { what: 'הערות רציפות (run-on) — ההערה הבאה ממשיכה את קודמתה באותה שורה.', body: 'חוסך גובה בסרגל ההערות כשיש הערות רבות וקצרות (סגנון מהדורות ישנות). כשכבוי — כל הערה נפתחת בשורה משלה, קריא יותר להערות ארוכות.' },
    en: { what: 'Run-on notes — the next note continues the previous on the same line.', body: 'Saves bar height with many short notes (old-edition style). Disabled — each note opens its own line, more readable for long notes.' }
  },
  'footnote-last-line': {
    he: { what: 'איך נגמרת השורה האחרונה של ההערות בעמוד, כשההערות רציפות.', body: '«מילוי» מרחיב מעט את הרווחים בשורות ההערות, באותם גבולות של מילוי השורה האחרונה בגוף הספר. אם צריך רווחים גדולים מדי, השורה נשארת צמודה לימין.' },
    en: { what: 'How the last line of the notes on a page ends, with run-on notes.', body: '“Fill” widens the spaces in the note lines slightly, within the limits used for the last line in the body. When the spaces would be too wide the line stays at the right.' }
  },
  'footnote-rule-gap-px': {
    he: { what: 'הרווח שמעל השורה הראשונה של ההערות.', body: 'כשיש קו הפרדה הרווח הוא בין הקו להערות, וכשאין קו הוא בין הטקסט להערות. הוא נלקח מהמקום של הטקסט, ולכן ספר עם הרבה הערות עשוי להתארך מעט. העמוד מוותר עליו כשבגללו ההערה הייתה נחתכת, השורה שלה הייתה עוברת לעמוד הבא, או ששורה אחת הייתה נשארת לבדה בראש טור.' },
    en: { what: 'Space above the first note line.', body: 'With a separator rule the space is between the rule and the notes; without one it is between the text and the notes. It is taken from the space of the text, so a book with many notes may grow slightly. The page gives it up when the note would otherwise be cut, its line would move to the next page, or a single line would be left alone at the top of a column.' }
  },
  'band-balance': {
    he: { what: 'שני הטורים שמעל כותרת רחבה נגמרים באותו גובה.', body: 'פסקה אחת נפתחת לעוד שורה ברווחי מילים, או שהשורות מתרווחות מעט. כשאין פסקה מתאימה נשאר הפרש, לרוב קטן משורה.' },
    en: { what: 'Both columns above a wide heading end at the same height.', body: 'One paragraph gains a line through its word spaces, or the lines open slightly. When no paragraph fits a difference remains, usually smaller than a line.' }
  },
  'image-text-gap-px': {
    he: { what: 'הרווח בין תמונה לבין הטקסט שעובר לצידה.', body: 'חל על תמונה בצד הפסקה ועל תמונה באמצע הטור, שהטקסט עובר משני צדיה. תמונה בשורה משלה אינה משתנה.' },
    en: { what: 'Space between an image and the text running beside it.', body: 'Applies to an image at the side of a paragraph and to one in the middle of the column with text on both sides. An image on its own line is unaffected.' }
  },
  'toc-layout': {
    he: { what: 'פריסת תוכן העניינים בסגנון המקורי.', body: '«מיושר»: הכותרות, שורות תת-הכותרות ומספרי העמודים עומדים על אותם שני גבולות, והעמודים מתמלאים. «מדורג»: הפריסה הקודמת, שבה כל חלק עובר לעמוד הבא בשלמותו. הסגנונות האחרים אינם משתנים.' },
    en: { what: 'Layout of the table of contents in the original style.', body: '“Aligned”: titles, sub-heading lines and page numbers share the same two edges and pages fill up. “Stepped”: the previous layout, where a part moves to the next page whole. Other styles are unaffected.' }
  },
  'toc-number-font': {
    he: { what: 'הגופן של מספרי העמודים בתוכן העניינים.', body: 'ריק = הגופן של השורה. חל גם על המספרים שבתוך שורות תת-הכותרות, ובכל סגנונות התוכן.' },
    en: { what: 'Font of the page numbers in the table of contents.', body: 'Empty = the font of the line. Also applies to numbers inside the sub-heading lines, in every contents style.' }
  },
  'toc-number-color': {
    he: { what: 'הצבע של מספרי העמודים בתוכן העניינים.', body: 'אפור מבדיל בין המספר לשם. שחור = כמו הטקסט.' },
    en: { what: 'Color of the page numbers in the table of contents.', body: 'Gray sets the number apart from the title. Black = as the text.' }
  },
  'fn-placement-mode': {
    he: { what: 'קובע באיזה עמוד נפתחת הערה שאין לה מקום מלא.', body: '«בעמוד של הסמן» (ברירת המחדל) — שורות הטקסט מסתדרות מחדש כך שההערה תמיד נפתחת ליד הסמן שלה. «טקסט תחילה» — הטקסט ממלא את העמוד, והערה עשויה לעבור לעמוד הבא. «הערות שלמות» — הערה לא נחתכת, ולכן נשאר מקום ריק והספר ארוך יותר.' },
    en: { what: 'Decides on which page a note starts when there is no room for all of it.', body: '“On the marker’s page” (the default) — the text lines are rearranged so the note always starts with its marker. “Text first” — the text fills the page and a note may move to the next page. “Whole notes” — a note is never split, so some space stays empty and the book is longer.' }
  },
  'fn-bar-max-height-px': {
    he: { what: 'תקרת גובה סרגל ההערות בעמוד (0 = ללא הגבלה).', body: 'מגביל כמה מהעמוד רשאיות ההערות לתפוס, כדי שגוף הטקסט לא ייעלם בעמוד עמוס. הערה שחורגת מהתקרה מטופלת לפי מדיניות «הערה ארוכה».' },
    en: { what: 'A cap on the note bar height (0 = unlimited).', body: 'Limits how much of the page notes may occupy so the body never disappears on a crowded page. A note exceeding the cap is handled by the long-note policy.' }
  },
  'long-footnote-policy': {
    he: { what: 'מדיניות המנוע להערה שאינה נכנסת במלואה בעמוד.', body: '«פיצול» (ברירת המחדל) — ההערה נחצית בין העמודים בהמשך טבעי; «העברה שלמה» — כולה עוברת לעמוד הבא (משאיר חלל); «דחייה לגוף» — חוזרת לטקסט הראשי, כמצב קונטרס.' },
    en: { what: 'The engine policy for a note that cannot fully fit on the page.', body: '“Split” (the default) — the note divides across pages at a natural break; “Move whole” — it moves entirely to the next page (leaving a gap); “Reject to body” — it returns to the main text, pamphlet-style.' }
  },
  'endnote-scope': {
    he: { what: 'היכן נדפסות הערות הסיום: בסוף הספר או בסוף כל פרק.', body: '«בסוף הספר» — כל ההערות נדפסות בעמודי הערות נפרדים, אחרי הטקסט כולו. «בסוף כל פרק» — ההערות של כל פרק נדפסות מיד אחרי הטקסט שלו, באותה זרימה של העמוד, ולפני הפרק הבא. פרק הוא כל מה שתחת כותרת 2 (וכן כותרת 1 או הקדמה). ברירת המחדל — בסוף כל פרק. ההגדרה פועלת רק כשאופן הצבת ההערות הוא «הערות סיום».' },
    en: { what: 'Where end notes are printed: at the end of the book or at the end of each chapter.', body: '“End of the book” — all notes are printed on separate note pages, after the whole text. “End of each chapter” — each chapter’s notes are printed right after its text, in the same page flow, before the next chapter. A chapter is everything under a heading 2 (also a heading 1 or an introduction). The default is the end of each chapter. This setting applies only when note placement is “Endnotes”.' }
  },
  'pdf-crop-marks': {
    he: { what: 'קווים קצרים בפינות הדף, שמראים לבית הדפוס היכן לחתוך.', body: 'הסימנים נדפסים מחוץ לשטח הספר, ולכן הדף ב-PDF גדול במעט מגודל הספר. הם נחוצים כשבית הדפוס מדפיס על גיליון גדול וחותך, ובמיוחד כשרקע, תמונה או עיטור מגיעים עד שפת הדף. יש לשאול את בית הדפוס אם הוא רוצה אותם. ההגדרה משפיעה על קובץ ה-PDF בלבד, ולא על העימוד.' },
    en: { what: 'Short lines at the page corners that show the printer where to cut.', body: 'The marks are printed outside the book area, so the PDF page is slightly larger than the book. They are needed when the printer prints on a larger sheet and trims it, especially when a background, an image or an ornament reaches the page edge. Ask your printer whether they want them. This setting affects the PDF file only, not the layout.' }
  },
  'export-bleed-mm': {
    he: { what: 'כמה מילימטרים הדף ב-PDF גולש מעבר לקו החיתוך, מכל צד.', body: 'רקע או תמונה שמגיעים עד שפת הדף צריכים להימשך מעט מעבר לקו החיתוך, כדי שלא יישאר פס לבן אם החיתוך סוטה במעט. המקובל הוא 3 מ״מ; 0 מבטל את הגלישה. ההגדרה משפיעה על קובץ ה-PDF בלבד, ולא על העימוד.' },
    en: { what: 'How many millimetres the PDF page extends beyond the trim line, on each side.', body: 'A background or an image that reaches the page edge should continue slightly past the trim line, so that no white strip remains if the cut is slightly off. 3 mm is customary; 0 turns the bleed off. This setting affects the PDF file only, not the layout.' }
  },
  'endnote-title-text': {
    he: { what: 'הכותרת שבראש עמודי הערות-הסיום.', body: 'למשל «הערות», «ביאורים» או «הערות וציונים». ריק — ברירת המחדל «הערות» בסגנון כותרת המקור. מוצג רק במצב «הערות סיום».' },
    en: { what: 'The heading atop the endnote pages.', body: 'For example “Notes”, “Commentary” or “Notes and References”. Empty — the default “Notes” in the source heading style. Shown only in endnote mode.' }
  },
  // ---- QUALITY ----
  'prevent-widows-top': {
    he: { what: 'מניעת «אלמנה» — שורה אחרונה של פסקה בראש עמוד.', body: 'אלמנה היא שורת-סיום בודדת של פסקה שנפלה לעמוד חדש — נחשבת לפגם טיפוגרפי. כשהמניעה פעילה המנוע משך שורה נוספת עמה (או דוחק את השורה לעמוד הקודם).' },
    en: { what: 'Prevent a “widow” — a paragraph’s lone last line at the top of a page.', body: 'A widow is a single closing line dropped onto a new page — considered a typographic flaw. When prevention is on, the engine pulls another line along (or pushes it back).' }
  },
  'prevent-orphans-top': {
    he: { what: 'מניעת «יתום» — שורה ראשונה של פסקה בסוף עמוד.', body: 'יתום היא שורת-פתיחה בודדת שנותרה בסוף העמוד בזמן ששאר הפסקה בעמוד הבא. המניעה מזיזה את השורה אל חברותיה.' },
    en: { what: 'Prevent an “orphan” — a paragraph’s lone first line at the bottom of a page.', body: 'An orphan is a single opening line left at the page bottom while the rest of the paragraph follows on the next page. Prevention moves the line to join its siblings.' }
  },
  'runt-min-width-pct': {
    he: { what: 'רוחב מזערי לשורת-חתך (runt) בסוף פסקה, באחוזים.', body: 'שורה אחרונה קצרה מדי (כמו מילה בודדת) נראית תלושה; מתחת לסף הזה המנוע מעבה את השורה הקודמת או משנה את השבירה.' },
    en: { what: 'Minimum width for a short last line (runt) at a paragraph end, in percent.', body: 'An overly short last line (a single word) looks detached; below this threshold the engine thickens the previous line or re-breaks the paragraph.' }
  },
  'balance-chapter-end': {
    he: { what: 'אופן סיום הפרק בעמוד האחרון שלו.', body: '«איזון» — הטורים בעמוד האחרון מתמלאים לגובה שווה (מראה מוקפד); «מתיחה» — הטורים נמתחים בריווח עד תחתית; «טבעי» — הטורים נגמרים כפי שנפלו.' },
    en: { what: 'How a chapter ends on its final page.', body: '“Balance” — the last page’s columns fill to equal heights (a polished look); “Stretch” — columns stretch by spacing to the bottom; “Natural” — columns end where they fall.' }
  },
  'residual-balance-mode': {
    he: { what: 'אופן איזון השאריות בסוף פרק ומעל פס טור אחד.', body: 'שארית היא 1–3 שורות שנותרו בטור אחד בעמוד האחרון של פרק או מעל פס. הסולם: זיהוי → הידוק העמוד הקודם → דחיפת שורות ממנו → איזון השארית בין הטורים → אבחון מוצהר. tighten-then-loosen (מומלץ): כל השלבים לפי הסדר; loosen-only: רק דחיפה; tighten-only: רק הידוק; balance-only: רק איזון במקום; off: כמו היום (הידוק ואז דחיפה, ללא איזון ואבחון חדש).' },
    en: { what: 'How residual lines are balanced at a chapter end or above a single-column band.', body: 'A residual is 1–3 lines left in one column on the last page of a chapter or above a band. The ladder: detect → tighten the previous page → push lines from it → balance the residual across columns → declared diagnostic. tighten-then-loosen (recommended): all stages in order; loosen-only: push only; tighten-only: tighten only; balance-only: balance in place only; off: today’s behavior (tighten then push, without the new balance and diagnostic).' }
  },
  'residual-min-lines': {
    he: { what: 'מספר השורות המזערי בשני הטורים יחד.', body: 'אם בעמוד האחרון של הקטע יש פחות שורות מזה (או טור ריק) — זו שארית שמפעילה את הסולם. טווח 2–8; ברירת מחדל 4 (שקול ל-2+2 שורות).' },
    en: { what: 'The minimum number of lines across both columns.', body: 'If the last page of the section has fewer lines than this (or an empty column), it is a residual that triggers the ladder. Range 2–8; default 4 (equivalent to 2+2 lines).' }
  },
  'residual-max-tighten': {
    he: { what: 'שיעור ההידוק האנכי המקסימלי בעמוד הקודם.', body: 'בשלב ההידוק מצמצמים ריווחי פסקאות וכותרות וריווח שורות עד ערך זה (יחס לגובה הטבעי). טווח 0.90–1.00; ברירת מחדל 0.95.' },
    en: { what: 'The maximum vertical tightening on the previous page.', body: 'The tighten stage compresses paragraph and heading gaps and line spacing down to this ratio of the natural height. Range 0.90–1.00; default 0.95.' }
  },
  'residual-max-stretch': {
    he: { what: 'שיעור המתיחה המקסימלי בעמוד הקודם בדחיפה קדימה.', body: 'כשדוחפים שורות מהעמוד הקודם, מרווחים את העמוד עד ערך זה. טווח 1.00–1.08; ברירת מחדל 1.05.' },
    en: { what: 'The maximum stretch on the previous page when pushing lines forward.', body: 'When lines are pushed from the previous page, its spacing is stretched up to this ratio. Range 1.00–1.08; default 1.05.' }
  },
  'residual-scope-chapter-end': {
    he: { what: 'הפעלת איזון השאריות בסוף פרק.', body: 'כאשר מופעל, הסולם רץ לפני פתיחת H0/H2 ובסוף המסמך. כבוי — נשארת ההתנהגות הקיימת בנקודות אלו.' },
    en: { what: 'Enable residual balancing at chapter ends.', body: 'When on, the ladder runs before H0/H2 openings and at the end of the document. Off — the existing behavior is kept at those points.' }
  },
  'residual-scope-before-band': {
    he: { what: 'הפעלת איזון השאריות מעל פס טור אחד.', body: 'כאשר מופעל, הסולם רץ גם מעל פס H3 באמצע עמוד (האזור שמעל הפס). כבוי — נשארת ההתנהגות הקיימת.' },
    en: { what: 'Enable residual balancing above a single-column band.', body: 'When on, the ladder also runs above an H3 band in the middle of a page (the area above the band). Off — the existing behavior is kept.' }
  },
  'imbalance-max-delta-px': {
    he: { what: 'הסט המרבי המותר בין גובה הטורים.', body: 'המנוע שואף לטורים שווים; הפרש עד לסף הזה (בפיקסלים) נחשב תקין ולא מצדיק התערבות. הקטנת הסף מחמירה את האיזון (עלול לגרור דחיקות).' },
    en: { what: 'The maximum allowed delta between column heights.', body: 'The engine aims at equal columns; a difference up to this threshold (in pixels) is considered fine and needs no intervention. Lowering it tightens balancing (may force pushes).' }
  },
  'aq-enabled': {
    he: { what: 'הפעלת «איכות אוטומטית» — כוונון ריווח-המילים בשורה.', body: 'AQ מרחיבה/מצמצת את הריווח בין מילים בטווח המותר כדי להימנע משורות דלילות או דחוסות. מומלץ להשאיר פעיל; הטווחים נשלטים בהגדרות AQ שלהלן.' },
    en: { what: 'Enable “Automatic Quality” — word-spacing tuning per line.', body: 'AQ widens/narrows inter-word spacing within the allowed range to avoid sparse or cramped lines. Recommended to keep on; the ranges are controlled by the AQ settings below.' }
  },
  'aq-word-spacing-min': {
    he: { what: 'ריווח המילים המזערי המותר (יחס לריווח הטבעי).', body: '0.95 — מותר לצמצם את הריווח עד 5% מהטבעי. צמצום מופרז «מדביק» מילים; אל תרדו מ-0.9 בטקסט מנוקד.' },
    en: { what: 'The minimum allowed word spacing (ratio to natural).', body: '0.95 — spacing may shrink up to 5% from natural. Over-shrinking glues words together; do not go below 0.9 on vowelized text.' }
  },
  'aq-stretch-to-bottom': {
    he: { what: 'מתיחת השורות עד תחתית הטור בעמוד מלא חלקית.', body: 'מונע «פס לבן» בתחתית עמוד שנגמר במקצת; המתיחה מפזרת את הריווח בין השורות במקום להשאיר חלל.' },
    en: { what: 'Stretch lines to the column bottom on a partially filled page.', body: 'Prevents a white band at the bottom of a partially filled page; stretching distributes spacing among the lines instead of leaving a gap.' }
  },
  // ---- ORNAMENTS ----
  'h2-orn-scope': {
    he: { what: 'לאילו חלקי H2 יוצמדו העיטורים.', body: 'העיטורים (עליון/תחתון/צד) יכולים ללוות את סימן הפרק, את כותרת הפרק או את שניהם. «ללא» — H2 נקי לחלוטין; הבחירה חלה על כל הפרקים בספר.' },
    en: { what: 'Which parts of an H2 carry ornaments.', body: 'Ornaments (top/bottom/side) may accompany the chapter sign, the chapter title, or both. “None” — a completely clean H2; the choice applies to every chapter in the book.' }
  },
  'chapter-end-ornament': {
    he: { what: 'העיטור שנחרת בסוף כל פרק.', body: 'העיטור עומד במרכז העמוד, צמוד לסוף הטקסט. פרק שנגמר בתחתית העמוד ואין מקום לעיטור — נשאר בלי עיטור. רוחבו וגובהו בהגדרות שלהלן.' },
    en: { what: 'The ornament engraved at every chapter end.', body: 'Centred on the page, right below the last line. When a chapter ends at the bottom of the page with no room left, the ornament is skipped. Width and height in the settings below.' }
  },
  'heading-dividers-h3-h6': {
    he: { what: 'קו מפריד עדין מעל כותרות H3–H6.', body: 'מוסיף קו דק לפני הכותרות הבינוניות ומפריד בינן לבין הטקסט שקדם להן — מסייע בספרים עם מבנה עמוק ותתי-כותרות רבים.' },
    en: { what: 'A subtle divider above H3–H6 headings.', body: 'Adds a thin rule before mid-level headings, separating them from preceding text — helpful in deeply structured books with many sub-headings.' }
  },
  // ---- THEMES / backgrounds ----
  'background-page-type': {
    he: { what: 'מחלקת העמוד שרקע העמוד (הכללי) חל עליה.', body: 'הרקע הכללי יכול להתמקד בעמודי טקסט רגילים, בעמודי פתיחה של ההקדמה או בעמודי פתיחת פרקים; רקעים מדויקים יותר נשלטים בהגדרות page-bg שלהלן.' },
    en: { what: 'The page class the (general) page background applies to.', body: 'The general background can target regular text pages, foreword openings or chapter openings; finer backgrounds are controlled by the page-bg settings below.' }
  },
  'page-bg-regular-mode': {
    he: { what: 'סוג הרקע לעמודי טקסט רגילים.', body: '«צבע» — משטח צבע עדין מאחורי הטקסט; «טקסטורה» — מרקם חוזר; «תמונה» — נכס גרפי קבוע; «ללא» — נייר לבן נקי. שקיפות נמוכה (15%) שומרת על קריאות.' },
    en: { what: 'The background kind for regular text pages.', body: '“Color” — a subtle wash behind the text; “Texture” — a repeating grain; “Image” — a fixed graphic; “None” — clean white paper. Low opacity (15%) preserves readability.' }
  },
  'imud-shaar-main': {
    he: { what: 'עיצוב שער ראשי מספריית IMUD המוטמעת.', body: 'הפניה חיה (imud:shaar-main:…) לאחד מ-32 השערים הראשיים של הפרויקט המקורי — בחירה מהבורר בפאנל «ספריית העיצובים» רושמת את העיצוב בשני צדדי המערכת ומפעילה אותו בעימוד. אין להקליד ידנית — השתמשו בבורר.' },
    en: { what: 'A main title page design from the embedded IMUD library.', body: 'A live reference (imud:shaar-main:…) to one of the source project’s 32 main gates — picking from the picker in the “Design library” panel registers the design on both sides and activates it in layout. Do not type manually — use the picker.' }
  },
  'imud-book-title': {
    he: { what: 'עקיפה של כותרת הספר בשער.', body: 'ריק — כותרת הספר נלקחת ממסמך השער/ההגדרות; מילוי טקסט כאן יציג אותו דווקא כן בכל השערים. שימושי לגרסאות מוקדות של אותו עימוד.' },
    en: { what: 'An override of the book title on the title page.', body: 'Empty — the title comes from the gate document/settings; text filled here displays it instead on all gates. Useful for targeted variants of the same layout.' }
  },
  'shaar-back-text': {
    he: { what: 'הטקסט הקבוע בשער האחורי (זכויות/קולופון).', body: 'בדרך כלל הצהרת זכויות יוצרים, שנת ההדפסה ופרטי מהדורה. מוצג בגופן/צבע ייעודיים לשער האחורי.' },
    en: { what: 'The fixed text on the back title page (copyright/colophon).', body: 'Usually the copyright notice, print year and edition details. Rendered in the back-gate’s dedicated font and color.' }
  },
  'enable-shaar-box-editor': {
    he: { what: 'עורך תיבות שער אינטראקטיבי בתצוגה (גרירה).', body: 'מציג ידיות גרירה על תיבות השער בתצוגה המקדימה; מיקומים נשמרים בהגדרת JSON ייעודית ונאכפים בעימוד. כיבוי — הגיאומטריה מההגדרות/הערכה בלבד.' },
    en: { what: 'The interactive title-box editor in preview (drag).', body: 'Shows drag handles on the title boxes in the preview; positions persist in a dedicated JSON setting and are enforced in layout. Disable — geometry from settings/the set only.' }
  },
  'imud-theme-set': {
    he: { what: 'ערכת שערים המוחלת אוטומטית בעליית התוכנה.', body: 'מספר ערכה מהמקור (1–40); 40 — ברירת המחדל (שערים עם רקע מעוצב). 0 — בלי ערכה בעלייה. הערכה הפעילה נשמרת בהגדרה השמורה של המשתמש.' },
    en: { what: 'The gate set applied automatically at app startup.', body: 'A set number from the source (1–40); 40 — the default (gates with a designed background). 0 — no boot set. The active set persists in the user’s saved settings.' }
  },
  // ---- ADVANCED ----
  'apply-mode': {
    he: { what: 'מתי שינוי הגדרה מיושם על התוצאה.', body: '«ידני» — רק לחיצת ⚡ מעמדת מחדש (מומלץ למסמכים גדולים); «חי-קל» — שינויים חזותיים (צבע/גודל תצוגה) נכנסים מיד; «חי-מלא» — כל שינוי מפעיל עימוד אוטומטי — נוח לניסויים, כבד לספרים שלמים.' },
    en: { what: 'When a setting change is applied to the result.', body: '“Manual” — only the ⚡ button re-typesets (recommended for large documents); “Live-light” — visual changes (colors/zoom) apply at once; “Live-all” — every change auto-typesets — great for experimentation, heavy for whole books.' }
  },
  'offline-guard': {
    he: { what: 'שומר הנתק-מהרשת (exit 7) — אוכף פעולה אופליין מלאה.', body: 'אם רכיב כלשהו מנסה לגשת לרשת החיצונית בזמן עימוד, הפעולה נפסקת בהודעה מפורשת במקום בקשה שקטה. כיבוי — לניפוי באגים בלבד.' },
    en: { what: 'The offline guard (exit 7) — enforces fully offline operation.', body: 'If any component attempts external network access during typesetting, the run halts with an explicit notice rather than a silent request. Disable — debugging only.' }
  },
  'diagnostics-enabled': {
    he: { what: 'הפעלת אבחון העימוד (דוח ממצאים).', body: 'האבחון אוסף ממצאים (תווים חסרים, נפילות, החלטות מנוע) ומוצג בלשונית הבדיקה. כיבוי חוסך זיכרון בעימודים ענקיים, במחיר דיווח מופחת.' },
    en: { what: 'Enable layout diagnostics (the findings report).', body: 'Diagnostics collects findings (missing glyphs, fallbacks, engine decisions) shown in the testing tab. Disabling saves memory on giant layouts at the cost of less reporting.' }
  },
  'trace-verbosity': {
    he: { what: 'רמת תיעוד המסלול (trace) של הנועד לניפוי באגים.', body: 'התיעוד נכתב ליומן ההרצה; «מלא» מפרט כל שלב — שימושי לאבחון עומק אך מכביד. בשיגרה — «רגיל».' },
    en: { what: 'The trace logging level, for debugging.', body: 'Logs go to the run log; “Full” details every stage — deep diagnosis but heavy. Day-to-day — “Standard”.' }
  },
  'underfill-threshold': {
    he: { what: 'סף «עמוד דליל» באחוזים; 0 — כיבוי הבדיקה.', body: 'עמוד שנגמר מוקדם מהסף מסומן כדליל בדוח — רמז לפסקה שנדחפה או לפרק שנפתח במקום הלא נכון. כלי בקרת איכות גלוי, לא תיקון אוטומטי.' },
    en: { what: 'The “sparse page” threshold in percent; 0 — check off.', body: 'A page ending above the threshold is flagged as sparse in the report — a hint at a pushed paragraph or a wrongly opened chapter. A visible quality gate, not an auto fix.' }
  },
  'editor-startup': {
    he: { what: 'במה ייפתח העורך בהפעלת התוכנה.', body: '«ריק» — מסמך חדש (ברירת המחדל); «מסמך לדוגמה» — טוען מסמך בדיקה קבוע ומעמד אותו מיד — נוח לבדיקת מראה והתקנה.' },
    en: { what: 'What the editor opens with at app launch.', body: '“Empty” — a fresh document (the default); “Sample” — loads a fixed test document and typesets it immediately — handy for checking looks and setup.' }
  },
  'ui-panels-default': {
    he: { what: 'מצב המדורים של לוח ההגדרות בעלייה.', body: '«מקופלים» — כל המדורים סגורים (הפריסה נקייה, מתאים לטור הסמלים); «פתוחים» — המדורים פרוסים מיד בפתיחה.' },
    en: { what: 'The state of the settings sections on startup.', body: '“Collapsed” — all sections closed (a clean panel, suits the icon rail); “Open” — sections expanded on opening.' }
  },
  'fn-delim-open': {
    he: { what: 'תו הפתיחה של הערת שוליים בטקסט המקור.', body: 'ברירת המחדל «[» — כל תוכן בתוחמים אלה נחשב הערה ומוצב לפי מצב ההערות. ניתן להחליף לתו אחר (כמו «{») אם הטקסט משתמש בסוגריים מרובעים לצרכים אחרים.' },
    en: { what: 'The opening delimiter of a footnote in the source text.', body: 'The default “[” — content within these delimiters is treated as a note and placed per the notes mode. Swap to another character (e.g. “{”) if the text uses brackets for other purposes.' }
  },
  'fn-delim-close': {
    he: { what: 'תו הסגירה של הערת שוליים בטקסט המקור.', body: 'תואם לתו הפתיחה; זוג לא תואם לא יזוהה כהערה. ברירת המחדל «]».' },
    en: { what: 'The closing delimiter of a footnote in the source text.', body: 'Must pair with the opening one; an unpaired delimiter is not recognized as a note. The default is “]”.' }
  },
  'en-line-prefix': {
    he: { what: 'קידומת שמסמנת הערת-סיום בשורה עצמאית.', body: 'שורה שנפתחת בקידומת זו נאספת כולה כהערה (ברירת המחדל «הערת סיום - »). ריק — המנגנון כבוי; הערות מזוהות רק בתוחמים.' },
    en: { what: 'A prefix marking an endnote on its own line.', body: 'A line opening with this prefix is collected whole as a note (the default “הערת סיום - ”). Empty — the mechanism is off; notes are recognized only via delimiters.' }
  }
};

// ---------------------------------------------------------------------------
// 5) תבניות סוג — להגדרות ללא הסבר ייעודי.
// ---------------------------------------------------------------------------
function typeBodyHe(b, ctx) {
  if (b.type === 'bool') {
    return `מתג הפעלה/כיבוי בתחום ${ctx.he}: כשההגדרה פעילה המנוע מיישם את הסעיף, וכשהיא כבויה — מדלג עליו. ברירת המחדל מוצגת בשורת העובדות שלהלן; שינוי הערך מפעיל עימוד מחדש לפי מדיניות השינויים.`;
  }
  if (b.type === 'enum') {
    return `בחירת ערך אחד מתוך ${(b.enum || []).length} אפשרויות. כל האפשרויות ומשמעותן מפורטות להלן; האפשרות הפעילה מסומנת. ערך שאינו נתמך נופל בעדינות לברירת המחדל ומדווח ביומן.`;
  }
  if (b.type === 'number') {
    const range = (b.min != null && b.max != null) ? `הטווח החוקי ${b.min}–${b.max}` : 'הטווח נקבע ברישום';
    return `ערך מספרי — ${range}. ערכים מוצמדים אוטומטית לטווח; שדה מרוקן מבטל את השינוי ומשאיר את הערך הקודם. שינוי מפעיל עימוד מחדש לפי מדיניות השינויים.`;
  }
  if (b.type === 'font') {
    return `בחירת משפחת גופן מהספרייה המוטמעת (439 משפחות) ומהקטלוג המורחב, וכן מגופנים מקומיים שנקלטו (בסימון «מקומי»). הגופן נמדד במדידת אמת לפני העימוד ומוטמע בייצוא ה-PDF — התצוגה והפלט תמיד זהים. האפשרות «— ירושה (ריק) —» יורשת מהגוף או מהרמה שמעל.`;
  }
  if (b.type === 'color') {
    return `בחירת צבע בערך HEX (בורר צבע מובנה). הצבע חל על הרכיב גם בתצוגה המקדימה וגם בייצוא ה-PDF — אין פער בין מה שרואים למה שמודפס.`;
  }
  return `טקסט חופשי שמוזן למנוע כערך ההגדרה. ערך ריק בדרך כלל משמעו ירושה מברירת המחדל או ביטול הסעיף; הערך נשמר עם התבנית ובפרויקט השמור.`;
}

function typeBodyEn(b, ctx) {
  if (b.type === 'bool') {
    return `An on/off switch within ${ctx.en}: enabled — the engine applies the behavior; disabled — it is skipped. The default is listed in the facts row below; changing the value re-applies the layout per the change policy.`;
  }
  if (b.type === 'enum') {
    return `Pick one of ${(b.enum || []).length} options; every option and its meaning is listed below, with the active one marked. An unsupported value falls back gracefully to the default and is reported.`;
  }
  if (b.type === 'number') {
    const range = (b.min != null && b.max != null) ? `legal range ${b.min}–${b.max}` : 'the registry-defined range';
    return `A numeric value — ${range}. Values are clamped automatically; an emptied field cancels the change and keeps the previous value. Changes re-apply the layout per the change policy.`;
  }
  if (b.type === 'font') {
    return `Pick a font family from the embedded library (439 families) and the extended catalog, or from locally imported fonts (marked “local”). The font is truly measured before layout and embedded in the PDF — preview and output always match. The “— inherit (empty) —” option inherits from the body or the parent level.`;
  }
  if (b.type === 'color') {
    return `Pick a color as a HEX value (built-in picker). It applies to the element in both the preview and the PDF export — what you see is what prints.`;
  }
  return `Free text passed to the engine as the setting’s value. Empty usually means inheriting the default or disabling the behavior; the value persists with the template and the saved project.`;
}

// ---------------------------------------------------------------------------
// 6) הרכבה וכתיבה.
// ---------------------------------------------------------------------------
function render() {
  const HELP = {};
  for (const b of BINDINGS) {
    const ctx = PANEL_CONTEXT[b.panelKey] || PANEL_CONTEXT.ADVANCED;
    const ov = ID_HELP[b.id];
    HELP[b.id] = {
      he: {
        what: ov ? ov.he.what : `«${b.labelHe}» — ${ctx.he}.`,
        body: ov ? ov.he.body : typeBodyHe(b, ctx)
      },
      en: {
        what: ov ? ov.en.what : `“${EN_LABELS[b.id] || b.id}” — ${ctx.en}.`,
        body: ov ? ov.en.body : typeBodyEn(b, ctx)
      }
    };
  }
  const parts = [];
  parts.push('// src/ui/help-registry.js — **נוצר אוטומטית** ע"י tools/gen-ui-help.js (אין לערוך ידנית)');
  parts.push('// רישום הסברי-עזרה לכל הגדרות הרישום (D-192) + פירוט אפשרויות enum + תוויות');
  parts.push('// אנגלית לערכת השפה (D-193). מקור: bindings.generated.js.');
  parts.push("'use strict';");
  parts.push('');
  parts.push('const HELP = ' + JSON.stringify(HELP, null, 1) + ';');
  parts.push('');
  parts.push('const OPT_HELP = ' + JSON.stringify(OPT_HELP, null, 1) + ';');
  parts.push('');
  parts.push('const EN_LABELS = ' + JSON.stringify(EN_LABELS, null, 1) + ';');
  parts.push('');
  parts.push('module.exports = { HELP, OPT_HELP, EN_LABELS };');
  return parts.join('\n') + '\n';
}

if (require.main === module) {
  const dest = path.join(RED, 'ui/precise/help-registry.js');
  fs.writeFileSync(dest, render());
  const reg = require(dest);
  const missing = BINDINGS.filter((b) => !reg.HELP[b.id]).map((b) => b.id);
  const unlabeled = BINDINGS.filter((b) => !EN_LABELS[b.id]).map((b) => b.id);
  console.log('help-registry.js written:', dest, '(' + fs.statSync(dest).size + ' bytes)');
  console.log('HELP entries:', Object.keys(reg.HELP).length, '/', BINDINGS.length, 'bindings');
  console.log('EN labels:', Object.keys(reg.EN_LABELS).length, '/', BINDINGS.length);
  console.log('OPT_HELP values:', Object.keys(reg.OPT_HELP).length);
  if (missing.length) { console.error('MISSING HELP:', missing); process.exit(1); }
  if (unlabeled.length) { console.error('MISSING EN LABELS:', unlabeled); process.exit(1); }
  // כיסוי אפשרויות: לכל enum נבדוק שכל ערך נתמך (או שמופיע לפחות ב-enum כללי)
  const gaps = [];
  for (const b of BINDINGS) {
    if (!Array.isArray(b.enum)) continue;
    for (const v of b.enum) if (!OPT_HELP[v] && !OPT_HELP[v + '@' + b.id]) gaps.push(b.id + ':' + v);
  }
  // אותו ערך בשתי הגדרות צריך תיאור לפי ההגדרה («ערך@הגדרה»); מפתח כפול דורס את הראשון בשקט
  const own = fs.readFileSync(__filename, 'utf8').split('const OPT_HELP = {')[1].split('\n};')[0];
  const keys = [...own.matchAll(/^  '([^']+)': \{/gm)].map((m) => m[1]), twice = keys.filter((k, i) => keys.indexOf(k) !== i);
  if (twice.length) { console.error('OPT_HELP כפול:', twice); process.exit(1); }
  console.log('enum values without OPT_HELP:', gaps.length, gaps.slice(0, 20));
}
