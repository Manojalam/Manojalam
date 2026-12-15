"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useId, useRef, useState, useCallback, useMemo, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { TextEntryTarget } from "@/lib/canvas/text-entry";
import { useEditor, EditorContent } from "@tiptap/react";
import { sutraMeaningFontSize } from "@/lib/canvas/sutra-meaning-size";
import { sutraOccurrences } from "@/lib/canvas/sutra-occurrences";
import { Extension, Mark, createDocument, getHTMLFromFragment, mergeAttributes, type Editor, type EditorOptions, type Command } from "@tiptap/core";
import { ParagraphLayout, PARAGRAPH_FIELDS, PARAGRAPH_KEYS, paragraphValue, adjustParagraphIndent } from "@/lib/canvas/paragraph-layout";
import { TemplateTextRole } from "@/lib/canvas/template-text-role";
import { cardSections, normalizeCardTemplates, templateInputFields } from "@/lib/canvas/card-templates";
import { normalizeTable } from "@/lib/canvas/table";
import { assignTemplateField, TEMPLATE_FIELD_ASSIGN_EVENT, type TemplateFieldAssignDetail } from "@/lib/canvas/template-field-command";
import { TemplateRowCollapse } from "@/lib/canvas/template-row-collapse";
import { FieldLabel, FieldTextStyle } from "@/lib/canvas/field-label";
import { flexibleCardLabels } from "@/lib/canvas/flexible-card";
import { SampleField } from "@/lib/canvas/sample-field";
import { TextToolGroup, TextToolPanel } from "./TextToolbarLayout";
import { SampleTagDialog } from "./SampleTagDialog";
import { LiteralDashStarterKit } from "@/lib/canvas/literal-dash-starter-kit";
import { Color } from "@tiptap/extension-color";
import { FontFamily } from "@tiptap/extension-font-family";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { cn } from "@/lib/utils";
import { FONT_OPTIONS, groupFontsByCategory } from "@/lib/fonts";
import type { InlineTextFormatDetail, InlineTextFormatSnapshot, SampleLabel } from "@/lib/types";
import { useUIStore } from "@/store/ui-store";
import { useCanvasStore } from "@/store/canvas-store";
import { pendingTemplateEdits, RichTextContentSync, textEditingSessions } from "@/lib/canvas/text-editing-session";
import { sameRichTextDocument } from "@/lib/canvas/rich-text-document-sync";
import {
  measureRichTextElement,
  textMeasurementFontsReady,
} from "@/lib/canvas/text-measurement";
import type { ContentMeasurement } from "@/lib/canvas/shape-fitting";
import type { ContentResizeReason } from "@/lib/canvas/node-sizing";
import { normalizePastedText, sanitizePastedHtml } from "@/lib/canvas/rich-text-paste";
import { forgetCustomColor, rememberCustomColor, normalizeHexColor } from "@/lib/canvas/custom-colors";
import {
  correctedGuideVerticalOffset,
  correctedGuideContentScale,
  correctedShapeFlowHorizontalOffset,
  correctedShapeFlowOffset,
  type RenderedBoundsRect,
  type ShapeTextHorizontalAlign,
  type ShapeTextVerticalAlign,
} from "@/lib/canvas/rich-text-guide-fit";
import { getRichTextScaleStyle } from "@/lib/canvas/rich-text-scale";
import { fontFamilyLabel, renderedSelectionFont } from "@/lib/canvas/rich-text-font";
import { renderedSelectionTextColor } from "@/lib/canvas/rich-text-color";
import { normalizeLinkDisplayText, normalizeLinkHref } from "@/lib/canvas/rich-text-link";
import {
  applyRichTextCommandAcrossRanges,
  canShowInlineTextToolbar,
  comparableRichTextColor,
  isTextToolFocusTarget,
  normalizeRichTextSelectionRanges,
  resolveRichTextAdditiveSelectionRanges,
  resolveCapturedTextAlign,
  resolveRichTextFormattingRanges,
  shouldKeepRichTextEditingActive,
  type RichTextCommandChain,
  type RichTextSelectionRange,
  type RichTextAlignment,
} from "@/lib/canvas/rich-text-toolbar";
import {
  defaultEnclosedSymbolTextColor,
  hasVisibleSymbolStyle,
  semanticSymbolFontFamily,
  symbolMarkStyle,
  type SymbolMarkAttributes,
} from "@/lib/canvas/symbol-style";
import {
  normalizeSymbolAppearance,
  OPEN_TEXT_TOOL_EVENT,
  TEXT_TOOL_EVENT,
  UPADHMANIYA_CHARACTER,
  type TextToolAction,
} from "@/lib/text-tools";
import { AlignCenter, AlignLeft, AlignRight, Eraser, GripVertical, Highlighter, IndentDecrease, IndentIncrease, List, ListOrdered, Link2, Paintbrush, Palette, RefreshCw, Unlink2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ColorPickerPanel } from "@/components/canvas/AppColorPicker";

// ── FontSize attribute (added via TextStyle global attributes, no custom commands) ──
const RICH_TEXT_PARSE_OPTIONS = { preserveWhitespace: "full" } as const;

const FontSize = Extension.create({
  name: "fontSize",
  addOptions() { return { types: ["textStyle"] }; },
  addGlobalAttributes() {
    return [{
      types: this.options.types,
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (el) => el.style.fontSize || null,
          renderHTML: (attrs) => attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {},
        },
        sutraMeaning: { default: null, parseHTML: el => el.getAttribute("data-sutra-meaning") === "true" || null, renderHTML: attrs => attrs.sutraMeaning ? { "data-sutra-meaning": "true" } : {} },
        sutraMeaningScale: { default: null, parseHTML: el => el.hasAttribute("data-sutra-meaning-scale") ? Number(el.getAttribute("data-sutra-meaning-scale")) : null, renderHTML: attrs => attrs.sutraMeaningScale ? { "data-sutra-meaning-scale": String(attrs.sutraMeaningScale) } : {} },
      },
    }];
  },
});

const Superscript = Mark.create({
  name: "superscript",
  excludes: "subscript",
  parseHTML() { return [{ tag: "sup" }]; },
  renderHTML() { return ["sup", 0]; },
});

const Subscript = Mark.create({
  name: "subscript",
  excludes: "superscript",
  parseHTML() { return [{ tag: "sub" }]; },
  renderHTML() { return ["sub", 0]; },
});

const ScopedHighlight = Highlight.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      vidyaScope: {
        default: null,
        parseHTML: (element) => {
          if (element.getAttribute("data-vidya-whole-highlight") === "true") return "whole";
          if (element.getAttribute("data-vidya-explicit-highlight") === "true") return "explicit";
          return null;
        },
        renderHTML: (attributes) => {
          if (attributes.vidyaScope === "whole") {
            return { "data-vidya-whole-highlight": "true" };
          }
          if (attributes.vidyaScope === "explicit") {
            return { "data-vidya-explicit-highlight": "true" };
          }
          return {};
        },
      },
    };
  },
});

const SymbolStyle = Mark.create({
  name: "symbolStyle",
  inclusive: false,
  addAttributes() {
    return {
      enclosure: {
        default: "none",
        parseHTML: (element) => element.getAttribute("data-symbol-enclosure") ?? "none",
        renderHTML: (attributes) => ({ "data-symbol-enclosure": attributes.enclosure }),
      },
      fillColor: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-symbol-fill"),
        renderHTML: (attributes) => attributes.fillColor ? { "data-symbol-fill": attributes.fillColor } : {},
      },
      borderColor: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-symbol-border"),
        renderHTML: (attributes) => attributes.borderColor ? { "data-symbol-border": attributes.borderColor } : {},
      },
      scale: {
        default: 1,
        parseHTML: (element) => Number.parseFloat(element.getAttribute("data-symbol-scale") ?? "1"),
        renderHTML: (attributes) => ({ "data-symbol-scale": attributes.scale }),
      },
      font: {
        default: "inherit",
        parseHTML: (element) => element.getAttribute("data-symbol-font") ?? "inherit",
        renderHTML: (attributes) => ({ "data-symbol-font": attributes.font }),
      },
      semanticId: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-symbol-id"),
        renderHTML: (attributes) => attributes.semanticId ? { "data-symbol-id": attributes.semanticId } : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[data-vidya-symbol]" }];
  },
  renderHTML({ HTMLAttributes, mark }) {
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-vidya-symbol": "true",
        style: symbolMarkStyle(mark.attrs as SymbolMarkAttributes),
      }),
      0,
    ];
  },
});

const ShapeTextFlowGuides = Extension.create({
  name: "shapeTextFlowGuides",
  addProseMirrorPlugins() {
    const guide = (className: string, side: number) => Decoration.widget(0, () => {
      const element = document.createElement("span");
      element.className = `shape-text-flow-guide ${className}`;
      element.dataset.shapeTextFlowGuide = "true";
      element.setAttribute("aria-hidden", "true");
      element.contentEditable = "false";
      return element;
    }, { side, ignoreSelection: true });
    return [new Plugin({
      key: new PluginKey("shapeTextFlowGuides"),
      props: {
        decorations(state) {
          return DecorationSet.create(state.doc, [
            guide("shape-text-flow-guide-left", -2),
            guide("shape-text-flow-guide-right", -1),
          ]);
        },
      },
    })];
  },
});

/**
 * Apply a rendering-only font fallback to raw keyboard and paste input. This
 * uses a ProseMirror decoration, so getHTML(), copy, undo, and persistence keep
 * the exact U+1CF6 character the user entered—no replacement mark is stored.
 */
const UpadhmaniyaPresentation = Extension.create({
  name: "upadhmaniyaPresentation",
  addProseMirrorPlugins() {
    const fontFamily = semanticSymbolFontFamily("upadhmaniya");
    return [new Plugin({
      key: new PluginKey("upadhmaniyaPresentation"),
      props: {
        decorations(state) {
          if (!fontFamily) return null;
          const decorations: Decoration[] = [];
          state.doc.descendants((node, position) => {
            if (!node.isText || !node.text?.includes(UPADHMANIYA_CHARACTER)) return;
            let offset = node.text.indexOf(UPADHMANIYA_CHARACTER);
            while (offset >= 0) {
              decorations.push(Decoration.inline(
                position + offset,
                position + offset + UPADHMANIYA_CHARACTER.length,
                {
                  "data-vidya-raw-symbol": "upadhmaniya",
                  style: `font-family:${fontFamily}`,
                }
              ));
              offset = node.text.indexOf(
                UPADHMANIYA_CHARACTER,
                offset + UPADHMANIYA_CHARACTER.length
              );
            }
          });
          return DecorationSet.create(state.doc, decorations);
        },
      },
    })];
  },
});

const additiveTextSelectionKey = new PluginKey<DecorationSet>("additiveTextSelection");

/**
 * ProseMirror intentionally models one native selection. These decorations
 * render the retained ranges used by Ctrl/Cmd-additive selection without
 * changing document content or persistence.
 */
const AdditiveTextSelection = Extension.create({
  name: "additiveTextSelection",
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      key: additiveTextSelectionKey,
      state: {
        init: () => DecorationSet.empty,
        apply(transaction, decorations) {
          const ranges = transaction.getMeta(additiveTextSelectionKey) as
            | RichTextSelectionRange[]
            | undefined;
          if (ranges) {
            return DecorationSet.create(
              transaction.doc,
              ranges.map(({ from, to }) => Decoration.inline(from, to, {
                class: "vidya-additive-text-selection",
                "data-vidya-additive-text-selection": "true",
              }))
            );
          }
          return decorations.map(transaction.mapping, transaction.doc);
        },
      },
      props: {
        decorations(state) {
          return additiveTextSelectionKey.getState(state) ?? null;
        },
      },
    })];
  },
});

// ── Stable extension list ──────────────────────────────────────────────────
const EXTENSIONS = [
  LiteralDashStarterKit.configure({
    underline: false,
    link: {
      defaultProtocol: "https",
      openOnClick: false,
      HTMLAttributes: {
        target: "_blank",
        rel: "noopener noreferrer",
      },
    },
  }),
  ParagraphLayout,
  TemplateRowCollapse,
  TemplateTextRole,
  FieldLabel,
  SampleField,
  // Keep color and font spans outside links so their underline inherits the glyph style.
  FieldTextStyle,
  Color,
  FontFamily,
  FontSize,
  Underline,
  Superscript,
  Subscript,
  SymbolStyle,
  UpadhmaniyaPresentation,
  ScopedHighlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ["heading", "paragraph"] }),
  ShapeTextFlowGuides,
  AdditiveTextSelection,
];

/** Measure only rendered glyphs; editor decorations must never change text fit. */
function renderedTextBounds(content: HTMLElement): RenderedBoundsRect | null {
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;

  while (walker.nextNode()) {
    const textNode = walker.currentNode as Text;
    if (!textNode.data.trim()) continue;
    const parent = textNode.parentElement;
    if (parent?.closest('[data-shape-text-flow-guide="true"]')) continue;

    const range = document.createRange();
    range.selectNodeContents(textNode);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      left = Math.min(left, rect.left);
      top = Math.min(top, rect.top);
      right = Math.max(right, rect.right);
      bottom = Math.max(bottom, rect.bottom);
    }
    range.detach();
  }

  return Number.isFinite(left) && Number.isFinite(top) && Number.isFinite(right) && Number.isFinite(bottom)
    ? {
        left,
        top,
        right,
        bottom,
        width: Math.max(0, right - left),
        height: Math.max(0, bottom - top),
      }
    : null;
}

const SIZE_PRESETS = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48];

/** Gap in px kept between the selection and the bottom of the floating toolbar. */
const TOOLBAR_GAP = 10;

function selectedMarkValue(
  editor: Editor,
  markName: string,
  attribute?: string,
  selectedRanges?: readonly RichTextSelectionRange[]
): string | null | "mixed" {
  const ranges = selectedRanges?.length
    ? selectedRanges
    : editor.state.selection.empty
      ? []
      : [{
          from: editor.state.selection.from,
          to: editor.state.selection.to,
        }];
  if (!ranges.length) return null;
  const values = new Set<string>();
  for (const { from, to } of ranges) {
    editor.state.doc.nodesBetween(from, to, (node) => {
      if (!node.isText) return;
      const mark = node.marks.find((candidate) => candidate.type.name === markName);
      if (!attribute) values.add(mark ? "present" : "absent");
      else values.add(mark?.attrs?.[attribute] == null ? "absent" : String(mark.attrs[attribute]));
    });
  }
  if (values.size > 1) return "mixed";
  const value = values.values().next().value;
  return value && value !== "absent" ? value : null;
}

function explicitTextColors(editor: Editor): string[] {
  const colors = new Map<string, string>();
  editor.state.doc.descendants((node) => {
    if (!node.isText) return;
    const color = node.marks.find((mark) => mark.type.name === "textStyle")?.attrs?.color;
    const comparable = comparableRichTextColor(color);
    if (comparable && typeof color === "string" && !colors.has(comparable)) {
      colors.set(comparable, color);
    }
  });
  return [...colors.values()];
}

function browserTextSelectionRanges(editor: Editor): RichTextSelectionRange[] {
  const selection = window.getSelection();
  const root = editor.view.dom;
  if (!selection?.rangeCount) return [];

  const ranges: RichTextSelectionRange[] = [];
  for (let index = 0; index < selection.rangeCount; index += 1) {
    const range = selection.getRangeAt(index);
    const startParent = range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentNode;
    const endParent = range.endContainer.nodeType === Node.ELEMENT_NODE
      ? range.endContainer
      : range.endContainer.parentNode;
    if (
      !startParent
      || !endParent
      || !root.contains(startParent)
      || !root.contains(endParent)
    ) continue;
    try {
      ranges.push({
        from: editor.view.posAtDOM(range.startContainer, range.startOffset),
        to: editor.view.posAtDOM(range.endContainer, range.endOffset),
      });
    } catch {
      // The selection can briefly reference a decoration node being redrawn.
    }
  }
  return normalizeRichTextSelectionRanges(ranges, editor.state.doc.content.size);
}

function selectedBlockTextAlign(editor: Editor): string | undefined {
  if (typeof window === "undefined") return undefined;
  const { node } = editor.view.domAtPos(editor.state.selection.from);
  const element = node instanceof Element ? node : node.parentElement;
  const block = element?.closest("p,h1,h2,h3,h4,h5,h6");
  if (!block || !editor.view.dom.contains(block)) return undefined;
  return window.getComputedStyle(block).textAlign;
}

function captureInlineFormat(
  editor: Editor,
  nodeAlignment?: RichTextAlignment
): InlineTextFormatSnapshot {
  const { from, to, $from } = editor.state.selection;
  let marks = $from.marks();
  let foundText = false;
  editor.state.doc.nodesBetween(from, to, (node) => {
    if (foundText || !node.isText || !node.text?.length) return;
    marks = node.marks;
    foundText = true;
  });
  const hasMark = (name: string) => marks.some((mark) => mark.type.name === name);
  const markAttributes = (name: string) => marks.find((mark) => mark.type.name === name)?.attrs;
  const textStyle = markAttributes("textStyle");
  const highlight = markAttributes("highlight");
  const textAlign = resolveCapturedTextAlign(
    $from.parent.attrs.textAlign,
    selectedBlockTextAlign(editor),
    nodeAlignment
  );
  return {
    bold: hasMark("bold"),
    italic: hasMark("italic"),
    strike: hasMark("strike"),
    underline: hasMark("underline"),
    superscript: hasMark("superscript"),
    subscript: hasMark("subscript"),
    fontSize: typeof textStyle?.fontSize === "string" ? textStyle.fontSize : undefined,
    fontFamily: typeof textStyle?.fontFamily === "string" ? textStyle.fontFamily : undefined,
    textColor: typeof textStyle?.color === "string" ? textStyle.color : undefined,
    highlightColor: typeof highlight?.color === "string" ? highlight.color : undefined,
    textAlign,
  };
}

interface Anchor { top: number; bottom: number; left: number }
interface Point { top: number; left: number }

function FormatButton({
  active,
  mixed,
  onAction,
  children,
  title,
  textToolTrigger,
}: {
  active?: boolean;
  mixed?: boolean;
  onAction: () => void;
  children: React.ReactNode;
  title: string;
  textToolTrigger?: boolean;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      data-universal-text-tools={textToolTrigger ? "integrated-trigger" : undefined}
      onMouseDown={(event) => { event.preventDefault(); onAction(); }}
      onClick={event => { if (event.detail === 0) onAction(); }}
      className={cn(
        "flex h-8 min-w-8 items-center justify-center rounded-md px-1.5 text-xs font-medium transition-colors",
        active ? "bg-primary text-primary-foreground" : "hover:bg-muted text-foreground",
        mixed && "ring-1 ring-inset ring-primary/60 bg-primary/10"
      )}
    >
      {children}
    </button>
  );
}

/** Clearing or painting formatting must not erase the selected field's template identity. */
function resetInlineFormatting(restoreTemplate: boolean): Command {
  return ({ tr, state }) => {
    const { from, to } = tr.selection;
    const fields: { from: number; to: number; attrs: Record<string, unknown> }[] = [];
    tr.doc.nodesBetween(from, to, (node, position) => {
      if (!node.isText) return;
      const attrs = node.marks.find(mark => mark.type.name === "textStyle")?.attrs;
      if (attrs?.fieldInstance) fields.push({ from: Math.max(from, position), to: Math.min(to, position + node.nodeSize), attrs });
    });
    tr.removeMark(from, to);
    for (const field of fields) {
      const attrs = Object.fromEntries(["fieldInstance", "fieldLabel", "fieldOwner", "fieldName"].map(key => [key, field.attrs[key]]));
      const template = useCanvasStore.getState().settings.cardTemplates?.find(item => `card:${item.id}` === field.attrs.fieldOwner);
      const definition = template?.rows.flatMap(row => templateInputFields(row.fields)).find(item => item.id === field.attrs.fieldLabel);
      if (restoreTemplate && definition && template) Object.assign(attrs, { color: definition.color || template.style.textColor || null, fontSize: `${definition.fontSize ?? template.style.fontSize}px`, fontFamily: definition.fontFamily || template.style.fontFamily || null });
      tr.addMark(field.from, field.to, state.schema.marks.textStyle.create(attrs));
      if (restoreTemplate && definition) for (const name of ["bold", "italic", "underline", "strike", "superscript", "subscript"] as const) if (definition[name]) tr.addMark(field.from, field.to, state.schema.marks[name].create());
      if (restoreTemplate && definition?.highlightColor) tr.addMark(field.from, field.to, state.schema.marks.highlight.create({ color: definition.highlightColor }));
    }
    return true;
  };
}

interface RichTextEditorProps {
  inputId?: string;
  inputLabel?: string;
  valueInput?: boolean;
  templateText?: boolean;
  /** The parent editor already batches text changes before updating the board. */
  managesOwnDraft?: boolean;
  /** With no text range, formatting applies to this cell's full text. */
  tableCellText?: boolean;
  nodeId?: string;
  initialContent: string;
  editable: boolean;
  placeholder?: string;
  className?: string;
  /** Identifies the current text and authored typography presentation. */
  measurementKey?: string;
  /** Current unscaled content-box width in canvas CSS pixels. */
  measurementWidth?: number;
  /** Whole-node authored font size, before temporary visual fitting. */
  measurementFontSize?: number;
  /** Visual scale used only by fixed/layout-owned boxes. */
  contentScale?: number;
  /** Keep the final rendered glyph bounds inside the owning shape label guide. */
  constrainToShapeGuide?: boolean;
  /** Allow the guide to reduce content scale when Auto-fit is explicitly enabled. */
  allowGuideScaleCorrection?: boolean;
  /** Align rectangular labels from their visible glyph bounds, not hidden line-box space. */
  guideVerticalAlign?: ShapeTextVerticalAlign;
  guideVerticalInset?: number;
  guideRotation?: number;
  /** Exclusion polygons that let wrapped text occupy a non-rectangular silhouette. */
  shapeTextFlow?: {
    leftExclusion: string;
    rightExclusion: string;
    verticalOffset?: number;
    verticalAlign?: ShapeTextVerticalAlign;
    verticalInset?: number;
    rotation?: number;
    guideWidth?: number;
    guideHeight?: number;
  };
  /** Whole-object alignment from the inspector; applied to ALL paragraphs when it changes */
  blockAlign?: "left" | "center" | "right" | "justify";
  initialFocusPoint?: TextEntryTarget | null;
  onChange: (html: string) => void;
  onContentSizeChange?: (size: ContentMeasurement, reason: ContentResizeReason) => void;
  onBlur?: () => void;
}

export function RichTextEditor({
  inputId, inputLabel, valueInput = false,
  templateText = false, tableCellText = false, managesOwnDraft = false,
  nodeId,
  initialContent,
  editable,
  placeholder,
  className,
  measurementKey,
  measurementWidth,
  measurementFontSize,
  contentScale = 1,
  constrainToShapeGuide = false,
  allowGuideScaleCorrection = false,
  guideVerticalAlign = "middle",
  guideVerticalInset = 0,
  guideRotation = 0,
  shapeTextFlow,
  blockAlign,
  initialFocusPoint: target,
  onChange,
  onContentSizeChange,
  onBlur,
}: RichTextEditorProps) {
  const initialFocusPoint = target && "clientX" in target ? target : null;
  const editorId = useId();
  // A selection in another cell must not rerender every text surface.
  const isActiveEditor = useUIStore(state => editable && state.activeTextSelection?.editorId === editorId);
  const dockedToolbar = useUIStore(state => editable && !valueInput && state.inlineTextToolbarHost && state.inlineTextToolbarHost.nodeId === nodeId
    ? state.inlineTextToolbarHost.element : null);
  const propertiesOpen = useUIStore(state => editable && (state.boardPanel === "selection" || state.boardPanel === "templates"));
  const setActiveTextSelection = useUIStore((state) => state.setActiveTextSelection);
  const clearOwnedTextSelection = useCallback(() => {
    if (useUIStore.getState().activeTextSelection?.editorId === editorId) setActiveTextSelection(null);
  }, [editorId, setActiveTextSelection]);
  // A cell drops its nodeId when editing ends. Release only that editor's
  // snapshot so the inspector cannot remain attached to a departed cell.
  useEffect(() => {
    if (!editable || !nodeId) clearOwnedTextSelection();
    return clearOwnedTextSelection;
  }, [editable, nodeId, clearOwnedTextSelection]);
  const inlineFormatPainter = useUIStore((state) => editable ? state.inlineFormatPainter : null);
  const setInlineFormatPainter = useUIStore((state) => state.setInlineFormatPainter);
  const fieldData = useCanvasStore(state => nodeId ? state.nodes.find(node => node.id === nodeId)?.data : undefined);
  const fieldSettings = useCanvasStore(state => state.settings);
  const activeStyleTemplate = fieldSettings.styleTemplates?.find(template => template.id === fieldData?.styleTemplateId);
  const fieldLabels = fieldData?.freeCardLayout ? flexibleCardLabels(fieldData, fieldSettings) : [];
  const defaultBoardLinkColor = normalizeHexColor(fieldSettings.linkColor);
  const activeSampleTemplate = fieldSettings.sampleTemplates?.find(template => template.id === fieldData?.sampleDesignId);
  const [sampleTagSelection, setSampleTagSelection] = useState<{ from: number; to: number; width: number; format: Partial<SampleLabel> } | null>(null);
  const sampleTagOpen = useRef(false);
  const nodeLinkColor = normalizeHexColor(fieldData?.linkColor);
  const isFillableCard = templateText || !!fieldData?.cardTemplateId || !!fieldData?.sampleTemplateId;
  const deferTemplateEdits = editable && !managesOwnDraft && (templateText || (!!fieldData?.cardTemplateId && !fieldData.freeCardLayout));
  const boardLinkColor = isFillableCard ? undefined : activeStyleTemplate?.roles.find(role => role.id === "reference")?.color ?? nodeLinkColor ?? defaultBoardLinkColor;
  const customTextColors = useCanvasStore((state) => state.settings.customTextColors ?? []);
  const customHighlightColors = useCanvasStore((state) => state.settings.customHighlightColors ?? []);
  const legacyCustomColors = useCanvasStore((state) => state.settings.customColors ?? []);
  const customColors = useUIStore((state) => state.appSettings.customColors);
  const updateAppSettings = useUIStore((state) => state.updateAppSettings);
  const isOnlySelectedNode = useCanvasStore((state) => !nodeId || (state.selectedNodeIds.length === 1 && state.selectedNodeIds[0] === nodeId));
  const setSettings = useCanvasStore((state) => state.setSettings);
  const contentSyncRef = useRef(new RichTextContentSync(initialContent || ""));
  useLayoutEffect(() => {
    if (!editable || !nodeId) return;
    return textEditingSessions.begin(nodeId);
  }, [editable, nodeId]);

  const alignRef = useRef<RichTextEditorProps["blockAlign"]>(blockAlign);
  const alignFirstRun = useRef(true);
  // Anchor = topmost point of the current selection (used to place the bar above it).
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  // Drag = manual position set by the user; overrides the auto (above-selection) position.
  const [drag, setDrag] = useState<Point | null>(null);
  const [autoTop, setAutoTop] = useState(0);
  const [autoLeft, setAutoLeft] = useState(0);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ sx: number; sy: number; ox: number; oy: number } | null>(null);
  const [showColors,  setShowColors]  = useState(false);
  const [showHighlights, setShowHighlights] = useState(false);
  const [showFonts,   setShowFonts]   = useState(false);
  const [showSizes,   setShowSizes]   = useState(false);
  const [showLink, setShowLink] = useState(false);
  const [showColorReplace, setShowColorReplace] = useState(false);
  const [replaceFromColor, setReplaceFromColor] = useState("");
  const [replaceToColor, setReplaceToColor] = useState("#ef4444");
  const [additiveSelectionRanges, setAdditiveSelectionRanges] = useState<RichTextSelectionRange[]>([]);
  const [pickerTextColorSnapshot, setPickerTextColorSnapshot] = useState<string | null | "mixed">(null);
  const [pickerHighlightSnapshot, setPickerHighlightSnapshot] = useState<string | null | "mixed">(null);
  const [linkText, setLinkText] = useState("");
  const [linkHref, setLinkHref] = useState("");
  const [linkEditing, setLinkEditing] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [renderedContentScale, setRenderedContentScale] = useState(contentScale);
  const requestedFlowOffset = Math.max(0, shapeTextFlow?.verticalOffset ?? 0);
  const [renderedFlowOffset, setRenderedFlowOffset] = useState(requestedFlowOffset);
  const [renderedFlowHorizontalOffset, setRenderedFlowHorizontalOffset] = useState(0);
  const [renderedGuideVerticalOffset, setRenderedGuideVerticalOffset] = useState(0);
  const renderedContentScaleRef = useRef(contentScale);
  const renderedFlowOffsetRef = useRef(requestedFlowOffset);
  const renderedFlowHorizontalOffsetRef = useRef(0);
  const renderedGuideVerticalOffsetRef = useRef(0);
  const shapeGuideCorrectionCountRef = useRef(0);
  const shapeGuideFrameRef = useRef(0);
  const richTextRootRef = useRef<HTMLDivElement>(null);
  const linkTextInputRef = useRef<HTMLInputElement>(null);
  const linkHrefInputRef = useRef<HTMLInputElement>(null);
  const linkDialogOpenRef = useRef(false);
  const colorReplaceDialogOpenRef = useRef(false);
  const textColorPickerOpenRef = useRef(false);
  const highlightPickerOpenRef = useRef(false);
  const linkTargetSelectionRef = useRef<{ from: number; to: number } | null>(null);
  const pickerSelectionRangesRef = useRef<RichTextSelectionRange[]>([]);
  const additiveSelectionRangesRef = useRef<RichTextSelectionRange[]>([]);
  const additivePointerRef = useRef<{
    baseRanges: RichTextSelectionRange[];
    anchorPosition: number | null;
    currentPosition: number | null;
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);
  const clearAdditiveOnPointerUpRef = useRef(false);
  const suppressAdditiveClickRef = useRef(false);
  const suppressAdditiveClickFrameRef = useRef(0);
  const onContentSizeChangeRef = useRef(onContentSizeChange);
  const measurementWidthRef = useRef(measurementWidth);
  const measurementFontSizeRef = useRef(measurementFontSize);
  const measurementKeyRef = useRef(measurementKey);
  const pendingReportReasonRef = useRef<ContentResizeReason>("input");
  const scheduledReportReasonRef = useRef<ContentResizeReason>("layout");
  const contentReportFrameRef = useRef(0);
  const lastReportedContentSizeRef = useRef<ContentMeasurement | null>(null);
  const savedSelectionRef = useRef<{ from: number; to: number } | null>(null);
  const selectAllOnEntryRef = useRef(false);
  useLayoutEffect(() => {
    const requestSelection = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId?: string; selectAll?: boolean }>).detail;
      if (detail?.nodeId === nodeId) selectAllOnEntryRef.current = detail.selectAll === true;
    };
    window.addEventListener("vidya:edit-node", requestSelection);
    return () => window.removeEventListener("vidya:edit-node", requestSelection);
  }, [nodeId]);
  const previousEditableRef = useRef(editable);
  const previousMeasurementKeyRef = useRef(measurementKey);
  const previousMeasurementWidthRef = useRef(measurementWidth);
  const hasMeasuredPresentationRef = useRef(false);
  const guidePresentationRef = useRef(`${measurementKey ?? ""}|${measurementWidth ?? ""}|${contentScale}`);
  const flowPresentationRef = useRef("");
  const guideAlignmentPresentationRef = useRef("");

  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => { onContentSizeChangeRef.current = onContentSizeChange; }, [onContentSizeChange]);
  useLayoutEffect(() => {
    measurementWidthRef.current = measurementWidth;
    measurementFontSizeRef.current = measurementFontSize;
    measurementKeyRef.current = measurementKey;
  }, [measurementFontSize, measurementKey, measurementWidth]);

  const setTextColorPickerOpen = useCallback((open: boolean) => {
    textColorPickerOpenRef.current = open;
    setShowColors(open);
  }, []);

  const setHighlightPickerOpen = useCallback((open: boolean) => {
    highlightPickerOpenRef.current = open;
    setShowHighlights(open);
  }, []);

  const hideToolbar = useCallback(() => {
    setAnchor(null);
    setDrag(null);
    setTextColorPickerOpen(false);
    setHighlightPickerOpen(false);
    setShowFonts(false);
    setShowSizes(false);
    if (!linkDialogOpenRef.current) setShowLink(false);
  }, [setHighlightPickerOpen, setTextColorPickerOpen]);

  useEffect(() => {
    if (!nodeId || isOnlySelectedNode) return;
    const frame = requestAnimationFrame(() => {
      linkDialogOpenRef.current = false;
      setShowLink(false);
      hideToolbar();
      if (useUIStore.getState().activeTextSelection?.nodeId === nodeId) {
        setActiveTextSelection(null);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [hideToolbar, nodeId, isOnlySelectedNode, setActiveTextSelection]);

  const reportContentSize = useCallback((
    activeEditor: Editor | null | undefined,
    reason: ContentResizeReason = "layout"
  ) => {
    // Blur can need a synchronous final measurement. It replaces any queued
    // report for the same editor instead of measuring the same DOM twice.
    cancelAnimationFrame(contentReportFrameRef.current);
    contentReportFrameRef.current = 0;
    const report = onContentSizeChangeRef.current;
    if (!report || !activeEditor || activeEditor.isDestroyed) return;
    const element = activeEditor?.view.dom as HTMLElement | undefined;
    if (!element) return;
    const measured = {
      ...measureRichTextElement(element, {
        maxWidth: measurementWidthRef.current ?? 480,
        fontSize: measurementFontSizeRef.current,
      }),
      ...(measurementKeyRef.current != null
        ? { presentationKey: measurementKeyRef.current }
        : {}),
      ...(measurementWidthRef.current != null
        ? { measurementWidth: measurementWidthRef.current }
        : {}),
    };
    if (measured.height <= 0) return;

    const previous = lastReportedContentSizeRef.current;
    const changed = !previous
      || Math.abs(previous.width - measured.width) > 1
      || Math.abs(previous.height - measured.height) > 1
      || Math.abs((previous.naturalWidth ?? 0) - (measured.naturalWidth ?? 0)) > 1
      || Math.abs((previous.naturalHeight ?? 0) - (measured.naturalHeight ?? 0)) > 1
      || Math.abs((previous.lineCount ?? 0) - (measured.lineCount ?? 0)) > 0.5
      || Math.abs((previous.lineHeight ?? 0) - (measured.lineHeight ?? 0)) > 0.5
      || previous.presentationKey !== measured.presentationKey
      || Math.abs((previous.measurementWidth ?? 0) - (measured.measurementWidth ?? 0)) > 1;
    if (!changed && reason !== "blur" && reason !== "fit") return;

    lastReportedContentSizeRef.current = measured;
    report(measured, reason);
  }, []);

  const scheduleContentReport = useCallback((
    activeEditor: Editor | null | undefined,
    reason: ContentResizeReason = "layout"
  ) => {
    const priority: Record<ContentResizeReason, number> = {
      layout: 0,
      input: 1,
      paste: 2,
      format: 2,
      blur: 3,
      fit: 3,
      conversion: 3,
    };
    if (contentReportFrameRef.current) {
      if (priority[reason] > priority[scheduledReportReasonRef.current]) {
        scheduledReportReasonRef.current = reason;
      }
      return;
    }
    scheduledReportReasonRef.current = reason;
    contentReportFrameRef.current = requestAnimationFrame(() => {
      contentReportFrameRef.current = 0;
      reportContentSize(activeEditor, scheduledReportReasonRef.current);
    });
  }, [reportContentSize]);

  useEffect(() => () => {
    cancelAnimationFrame(contentReportFrameRef.current);
    contentReportFrameRef.current = 0;
  }, []);

  // These options configure the editor view. Fresh objects make TipTap reconfigure
  // that view on every React render, including each echoed keystroke.
  const editorProps = useMemo<EditorOptions["editorProps"]>(() => {
    const attributes: Record<string, string> = inputId
      ? { id: inputId, role: "textbox", "aria-label": inputLabel || "Text", "aria-multiline": "true" }
      : {};
    return {
      // Canvas coordinates belong to React Flow. ProseMirror's browser scroll
      // can scroll its transformed ancestors and make the entire board jump.
      handleScrollToSelection: () => !!nodeId && !valueInput,
      attributes,
      handleKeyDown: (view, event) => {
        if (!valueInput || event.key !== "Tab") return false;
        // Include row actions and skip collapsed/disabled controls. Returning
        // false here lets the rich-text Tab shortcut insert another indent.
        const controls = Array.from(document.querySelectorAll<HTMLElement>('input, textarea, select, button, a[href], summary, [tabindex], [contenteditable="true"]'))
          .filter(element => element.tabIndex >= 0 && !element.matches(":disabled") && !element.closest('[inert], [aria-hidden="true"]')
            && !element.parentElement?.closest('[contenteditable="true"]')
            && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== "hidden")
          .sort((a, b) => (a.tabIndex > 0 ? a.tabIndex : Infinity) - (b.tabIndex > 0 ? b.tabIndex : Infinity));
        const next = controls[controls.indexOf(view.dom) + (event.shiftKey ? -1 : 1)];
        event.preventDefault(); event.stopPropagation();
        if (next) next.focus(); else view.dom.blur();
        return true;
      },
      transformPastedHTML: html => sanitizePastedHtml(html),
      transformPastedText: normalizePastedText,
    };
  }, [nodeId, valueInput, inputId, inputLabel]);
  // Later content changes (including undo and imported text) are reconciled by
  // the content-sync effect, which also protects active IME compositions.
  const [editorInitialContent] = useState(() => initialContent || "");
  const editor = useEditor({
    extensions: EXTENSIONS,
    parseOptions: RICH_TEXT_PARSE_OPTIONS,
    editorProps,
    content: editorInitialContent,
    editable,
    immediatelyRender: false,
    onUpdate({ editor }) {
      const reason = pendingReportReasonRef.current;
      pendingReportReasonRef.current = "input";
      const sync = contentSyncRef.current;
      if (deferTemplateEdits && editor.isFocused) {
        const { doc, schema } = editor.state;
        const state = useCanvasStore.getState();
        const boardId = state.board?.id;
        pendingTemplateEdits.schedule(sync, () => {
          const current = useCanvasStore.getState();
          if (current.board?.id !== boardId || !current.hasHydratedBoard) return;
          const html = getHTMLFromFragment(doc.content, schema);
          sync.emitted(html);
          onChange(html);
        }, () => !editor.isDestroyed && editor.view.composing);
        if (state.saveStatus !== "unsaved" || !state.hasUserChangedBoard) state.setSaveStatus("unsaved");
        if (reason !== "input") pendingTemplateEdits.flush(sync);
      } else {
        pendingTemplateEdits.flush(sync);
        const html = editor.getHTML();
        sync.emitted(html);
        onChange(html);
      }
      scheduleContentReport(editor, reason);
    },
    onBlur({ editor, event }) {
      pendingTemplateEdits.flush(contentSyncRef.current);
      if (sampleTagOpen.current) return;
      if (tableCellText && useUIStore.getState().propertiesTab === "text"
        && nodeId && useCanvasStore.getState().selectedNodeIds.includes(nodeId)
        && !(event.relatedTarget instanceof Element && event.relatedTarget.closest(".react-flow__node"))) return;
      reportContentSize(editor, "blur");
      const focusMovedToToolbar = toolbarRef.current?.contains(
        event.relatedTarget as globalThis.Node | null
      );
      const focusMovedToTextTool = isTextToolFocusTarget(event.relatedTarget);
      if (shouldKeepRichTextEditingActive({
        focusMovedToToolbar: !!focusMovedToToolbar,
        focusMovedToTextTool,
        textColorPickerOpen: textColorPickerOpenRef.current,
        highlightPickerOpen: highlightPickerOpenRef.current,
        linkDialogOpen: linkDialogOpenRef.current,
        colorReplaceDialogOpen: colorReplaceDialogOpenRef.current,
      })) return;
      hideToolbar();
      clearOwnedTextSelection();
      onBlur?.();
    },
  });

  useLayoutEffect(() => {
    if (!deferTemplateEdits) return;
    const owner = contentSyncRef.current;
    return () => pendingTemplateEdits.flush(owner);
  }, [deferTemplateEdits, nodeId, inputId]);

  const currentTextSelectionRanges = useCallback((): RichTextSelectionRange[] => {
    if (!editor) return [];
    if (additiveSelectionRangesRef.current.length) {
      return additiveSelectionRangesRef.current;
    }
    const { from, to, empty } = editor.state.selection;
    if (!empty) return [{ from, to }];
    const saved = savedSelectionRef.current;
    return saved && saved.from < saved.to ? [saved] : [];
  }, [editor]);

  const capturePickerSelectionRanges = useCallback(() => {
    if (!editor) return;
    const ranges = normalizeRichTextSelectionRanges(
      currentTextSelectionRanges(),
      editor.state.doc.content.size
    );
    if (!ranges.length) return;
    pickerSelectionRangesRef.current = ranges;
    setPickerTextColorSnapshot(renderedSelectionTextColor(editor, ranges));
    setPickerHighlightSnapshot(selectedMarkValue(editor, "highlight", "color", ranges));
  }, [currentTextSelectionRanges, editor]);

  const commitAdditiveSelectionRanges = useCallback((
    ranges: readonly RichTextSelectionRange[]
  ) => {
    if (!editor) return;
    const normalized = normalizeRichTextSelectionRanges(
      ranges,
      editor.state.doc.content.size
    );
    additiveSelectionRangesRef.current = normalized;
    setAdditiveSelectionRanges(normalized);
    editor.view.dispatch(
      editor.state.tr.setMeta(additiveTextSelectionKey, normalized)
    );
  }, [editor]);

  const clearAdditiveSelectionRanges = useCallback(() => {
    if (!editor || !additiveSelectionRangesRef.current.length) return;
    commitAdditiveSelectionRanges([]);
  }, [commitAdditiveSelectionRanges, editor]);

  const runAcrossTextSelectionRanges = useCallback((
    command: (chain: RichTextCommandChain) => RichTextCommandChain,
    options: { focus?: boolean } = {}
  ) => {
    if (!editor) return false;
    const ranges = currentTextSelectionRanges();
    return applyRichTextCommandAcrossRanges(editor, ranges, command, options);
  }, [currentTextSelectionRanges, editor]);

  useEffect(() => {
    const clear = (event: Event) => {
      const active = useUIStore.getState().activeTextSelection;
      if (!editor || !editor.isEditable || (!editor.isFocused && active?.editorId !== editorId)
        || !(event as CustomEvent<{ nodeIds: string[] }>).detail.nodeIds.includes(nodeId ?? "")) return;
      const ranges = currentTextSelectionRanges().sort((a, b) => b.from - a.from);
      if (!ranges.length) return;
      event.preventDefault();
      let chain = editor.chain();
      for (const range of ranges) chain = chain.deleteRange(range);
      chain.run();
    };
    window.addEventListener("vidya:clear-selected-text", clear);
    return () => window.removeEventListener("vidya:clear-selected-text", clear);
  }, [editor, editorId, nodeId, currentTextSelectionRanges]);

  const guidePresentation = `${measurementKey ?? ""}|${measurementWidth ?? ""}|${contentScale}`;
  const hasShapeTextFlow = !!shapeTextFlow;
  const flowVerticalAlign = shapeTextFlow?.verticalAlign ?? guideVerticalAlign;
  const flowVerticalInset = shapeTextFlow?.verticalInset ?? guideVerticalInset;
  const flowRotation = shapeTextFlow?.rotation ?? guideRotation;
  const flowHorizontalAlign: ShapeTextHorizontalAlign = blockAlign === "left"
    ? "left"
    : blockAlign === "right" ? "right" : "center";
  const flowPresentation = shapeTextFlow
    ? [
        guidePresentation,
        shapeTextFlow.leftExclusion,
        shapeTextFlow.rightExclusion,
        flowVerticalAlign,
        flowVerticalInset,
        flowRotation,
        flowHorizontalAlign,
        shapeTextFlow.guideWidth ?? 0,
        shapeTextFlow.guideHeight ?? 0,
      ].join("|")
    : "";
  const guideAlignmentPresentation = [
    guidePresentation,
    flowVerticalAlign,
    flowVerticalInset,
    flowRotation,
    hasShapeTextFlow ? "flow" : "rectangular",
  ].join("|");
  const reconcileShapeGuide = useCallback(() => {
    if (!constrainToShapeGuide || editor?.isEditable) return;
    const root = richTextRootRef.current;
    const content = editor?.view.dom as HTMLElement | undefined;
    const guide = root?.closest<HTMLElement>('[data-shape-label-content="true"]');
    if (!root || !content || !guide || typeof document === "undefined") return;

    // Shape-flow floats span the entire label box. Including them in the
    // range made the safety correction repeatedly shrink real text or push it
    // into a pointed tip. Only glyph bounds are relevant to this guard.
    const contentBounds = renderedTextBounds(content);
    if (!contentBounds) return;
    const guideBounds = guide.getBoundingClientRect();
    const guideLocalToScreenScale = guide.offsetHeight > 0
      ? guideBounds.height / guide.offsetHeight
      : 1;
    const currentScale = renderedContentScaleRef.current;
    const correctedScale = correctedGuideContentScale(
      currentScale,
      { width: contentBounds.width, height: contentBounds.height },
      { width: guideBounds.width, height: guideBounds.height },
      2,
      guideLocalToScreenScale,
      allowGuideScaleCorrection
    );
    if (
      correctedScale < currentScale - 0.001
      && shapeGuideCorrectionCountRef.current < 6
    ) {
      shapeGuideCorrectionCountRef.current += 1;
      renderedContentScaleRef.current = correctedScale;
      setRenderedContentScale(correctedScale);
      return;
    }

    // Flexbox centers the editor's complete line box. That box can include
    // invisible empty paragraphs or asymmetric font leading, so its visible
    // glyphs can still look substantially low or high. Align from the real
    // rendered glyph bounds after fonts, wrapping, inline sizes, and canvas
    // zoom have all been applied.
    if (Math.abs(flowRotation) < 0.001) {
      const rootBounds = root.getBoundingClientRect();
      const localToScreenScale = root.offsetHeight > 0
        ? rootBounds.height / root.offsetHeight
        : 1;
      const guideRect = {
        left: guideBounds.left,
        top: guideBounds.top,
        right: guideBounds.right,
        bottom: guideBounds.bottom,
        width: guideBounds.width,
        height: guideBounds.height,
      };

      if (hasShapeTextFlow) {
        const currentOffset = renderedFlowOffsetRef.current;
        const corrected = correctedShapeFlowOffset(
          currentOffset,
          contentBounds,
          guideRect,
          flowVerticalAlign,
          {
            inset: flowVerticalInset,
            localToScreenScale,
          }
        );
        if (
          Math.abs(corrected - currentOffset) * localToScreenScale > 0.75
          && shapeGuideCorrectionCountRef.current < 6
        ) {
          shapeGuideCorrectionCountRef.current += 1;
          renderedFlowOffsetRef.current = corrected;
          setRenderedFlowOffset(corrected);
        }

        // Paragraph alignment can override the shape default (inline toolbar).
        // Use the rendered value so optical correction does not recenter it.
        const firstBlock = root.querySelector("p, h1, h2, h3, li");
        const renderedAlign = firstBlock ? window.getComputedStyle(firstBlock).textAlign : undefined;
        const horizontalAlign = renderedAlign === "left" || renderedAlign === "right"
          ? renderedAlign
          : renderedAlign === "center" ? "center" : flowHorizontalAlign;
        const currentHorizontalOffset = renderedFlowHorizontalOffsetRef.current;
        const hasAuthoredIndent = !!root.querySelector('[style*="padding-left"], [style*="text-indent"]')
          || /^\s/.test(firstBlock?.textContent ?? "");
        const correctedHorizontal = hasAuthoredIndent ? 0 : correctedShapeFlowHorizontalOffset(
          currentHorizontalOffset,
          contentBounds,
          guideRect,
          horizontalAlign,
          {
            inset: flowVerticalInset,
            localToScreenScale,
          }
        );
        if (
          Math.abs(correctedHorizontal - currentHorizontalOffset) * localToScreenScale > 0.25
          && shapeGuideCorrectionCountRef.current < 6
        ) {
          shapeGuideCorrectionCountRef.current += 1;
          renderedFlowHorizontalOffsetRef.current = correctedHorizontal;
          setRenderedFlowHorizontalOffset(correctedHorizontal);
        }
      } else {
        const currentOffset = renderedGuideVerticalOffsetRef.current;
        const corrected = correctedGuideVerticalOffset(
          currentOffset,
          contentBounds,
          guideRect,
          flowVerticalAlign,
          {
            inset: flowVerticalInset,
            localToScreenScale,
          }
        );
        if (
          Math.abs(corrected - currentOffset) * localToScreenScale > 0.75
          && shapeGuideCorrectionCountRef.current < 6
        ) {
          shapeGuideCorrectionCountRef.current += 1;
          renderedGuideVerticalOffsetRef.current = corrected;
          setRenderedGuideVerticalOffset(corrected);
        }
      }
    }
  }, [
    allowGuideScaleCorrection,
    constrainToShapeGuide,
    editor,
    flowHorizontalAlign,
    flowRotation,
    flowVerticalAlign,
    flowVerticalInset,
    hasShapeTextFlow,
  ]);

  const scheduleShapeGuideReconciliation = useCallback(() => {
    cancelAnimationFrame(shapeGuideFrameRef.current);
    shapeGuideFrameRef.current = requestAnimationFrame(() => {
      shapeGuideFrameRef.current = 0;
      reconcileShapeGuide();
    });
  }, [reconcileShapeGuide]);

  useEffect(() => () => cancelAnimationFrame(shapeGuideFrameRef.current), []);

  useEffect(() => {
    if (constrainToShapeGuide) scheduleShapeGuideReconciliation();
  }, [
    constrainToShapeGuide,
    renderedContentScale,
    renderedFlowHorizontalOffset,
    renderedFlowOffset,
    renderedGuideVerticalOffset,
    scheduleShapeGuideReconciliation,
  ]);

  useLayoutEffect(() => {
    // Keep the caret scale and alignment steady while a keyboard owns the text.
    if (editable) return;
    const guideChanged = guidePresentationRef.current !== guidePresentation;
    const flowChanged = flowPresentationRef.current !== flowPresentation;
    const guideAlignmentChanged = guideAlignmentPresentationRef.current !== guideAlignmentPresentation;
    if (guideChanged) {
      guidePresentationRef.current = guidePresentation;
      renderedContentScaleRef.current = contentScale;
      setRenderedContentScale(contentScale);
    }
    if (flowChanged) {
      flowPresentationRef.current = flowPresentation;
      renderedFlowOffsetRef.current = requestedFlowOffset;
      setRenderedFlowOffset(requestedFlowOffset);
      renderedFlowHorizontalOffsetRef.current = 0;
      setRenderedFlowHorizontalOffset(0);
    }
    if (guideAlignmentChanged) {
      guideAlignmentPresentationRef.current = guideAlignmentPresentation;
      renderedGuideVerticalOffsetRef.current = 0;
      setRenderedGuideVerticalOffset(0);
    }
    if (guideChanged || flowChanged || guideAlignmentChanged) shapeGuideCorrectionCountRef.current = 0;
    scheduleShapeGuideReconciliation();
  }, [
    editable,
    contentScale,
    flowPresentation,
    guideAlignmentPresentation,
    guidePresentation,
    requestedFlowOffset,
    scheduleShapeGuideReconciliation,
  ]);

  useEffect(() => {
    if (!constrainToShapeGuide) return;
    const root = richTextRootRef.current;
    const content = editor?.view.dom as HTMLElement | undefined;
    const guide = root?.closest<HTMLElement>('[data-shape-label-content="true"]');
    if (!root || !content || !guide || typeof ResizeObserver === "undefined") return;
    let active = true;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scheduleShapeGuideReconciliation);
    });
    observer.observe(content);
    observer.observe(guide);
    void textMeasurementFontsReady().then(() => {
      if (active) {
        shapeGuideCorrectionCountRef.current = 0;
        scheduleShapeGuideReconciliation();
      }
    });
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [constrainToShapeGuide, editor, scheduleShapeGuideReconciliation]);

  const publishTextSelection = useCallback(() => {
    if (!editor || !nodeId) return;
    const visibleFont = renderedSelectionFont(editor, additiveSelectionRangesRef.current);
    const fontSizeValue = visibleFont.size;
    const parsedFontSize = typeof fontSizeValue === "string" ? Number.parseFloat(fontSizeValue) : undefined;
    const visibleColor = renderedSelectionTextColor(editor, additiveSelectionRangesRef.current);
    setActiveTextSelection({
      ...Object.fromEntries(PARAGRAPH_KEYS.map(key => [key, paragraphValue(key, editor.state.selection.$from.parent.attrs[key])])),
      nodeId,
      editorId,
      hasSelection: !editor.state.selection.empty || additiveSelectionRangesRef.current.length > 0,
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      strike: editor.isActive("strike"),
      superscript: editor.isActive("superscript"),
      subscript: editor.isActive("subscript"),
      fontSize: Number.isFinite(parsedFontSize) ? parsedFontSize : undefined,
      fontFamily: visibleFont.family && visibleFont.family !== "mixed" ? visibleFont.family : undefined,
      textColor: visibleColor && visibleColor !== "mixed" ? visibleColor : undefined,
      textColorMixed: visibleColor === "mixed",
      highlightColor: editor.getAttributes("highlight").color as string | undefined,
      textAlign: (["left", "center", "right", "justify"] as const).find((align) => editor.isActive({ textAlign: align })),
    });
  }, [editor, nodeId, editorId, setActiveTextSelection]);

  useEffect(() => {
    if (!editor || !nodeId) return;
    const assignField = (event: Event) => {
      const detail = (event as CustomEvent<TemplateFieldAssignDetail>).detail;
      if (!detail || detail.editorId !== editorId || detail.nodeId !== nodeId) return;
      if (!editable || !editor.isEditable || editor.isDestroyed) { detail.onResult("Double-click the object text first."); return; }
      const state = useCanvasStore.getState();
      const owner = state.nodes.find(node => node.id === nodeId);
      if (!owner || state.selectedNodeIds.length !== 1 || state.selectedNodeIds[0] !== nodeId || owner.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === owner.data.layerId && layer.locked) || useUIStore.getState().presentationMode) { detail.onResult("Select the editable object again."); return; }
      if (additiveSelectionRangesRef.current.length > 1) { detail.onResult("Select one continuous text range for this field."); return; }
      const cell = editor.view.dom.closest<HTMLElement>("[data-row][data-column]");
      if (cell ? cell.dataset.row !== detail.rowId || cell.dataset.column !== detail.columnId : detail.rowId !== undefined || detail.columnId !== undefined) { detail.onResult("Select the text in this table cell first."); return; }
      const card = cell ? normalizeTable(owner.data.table).rows.find(row => row.id === detail.rowId)?.templates?.[detail.columnId!] : undefined;
      const snapshot = cell ? card?.template : normalizeCardTemplates([owner.data.cardTemplateSnapshot])[0];
      const templateId = cell ? snapshot?.id : owner.data.cardTemplateId;
      const template = state.settings.cardTemplates?.find(item => item.id === templateId) ?? snapshot;
      if ((!cell && owner.data.freeCardLayout) || (cell && !card)) { detail.onResult("Choose a field in an attached template."); return; }
      const result = assignTemplateField(editor.state, template, cell ? card!.sections : cardSections(owner.data), detail);
      if (result.error) { detail.onResult(result.error); return; }
      if (!result.transaction) return;
      if (result.transaction.docChanged) state.pushHistory();
      pendingReportReasonRef.current = "input";
      editor.view.dispatch(result.transaction);
      editor.view.focus();
      savedSelectionRef.current = { from: editor.state.selection.from, to: editor.state.selection.to };
      publishTextSelection();
      detail.onResult();
    };
    window.addEventListener(TEMPLATE_FIELD_ASSIGN_EVENT, assignField);
    return () => window.removeEventListener(TEMPLATE_FIELD_ASSIGN_EVENT, assignField);
  }, [editable, editor, editorId, nodeId, publishTextSelection]);

  useEffect(() => {
    if (!editor || !nodeId) return;
    const applyList = (event: Event) => {
      const detail = (event as CustomEvent<{ nodeId: string; kind: "bullet" | "ordered" }>).detail;
      if (detail?.nodeId !== nodeId || !["bullet", "ordered"].includes(detail.kind)) return;
      pendingReportReasonRef.current = "format";
      const chain = editor.chain().selectAll();
      (detail.kind === "bullet" ? chain.toggleBulletList() : chain.toggleOrderedList()).run();
      scheduleContentReport(editor, "format");
    };
    window.addEventListener("vidya:apply-whole-text-list", applyList);
    return () => window.removeEventListener("vidya:apply-whole-text-list", applyList);
  }, [editor, nodeId, scheduleContentReport]);

  useEffect(() => {
    if (!editor || !nodeId) return;
    const applyFormat = (event: Event) => {
      const detail = (event as CustomEvent<InlineTextFormatDetail>).detail;
      if (!detail || detail.nodeId !== nodeId) return;
      const savedSelection = savedSelectionRef.current;
      if (
        editor.state.selection.empty
        && !savedSelection
        && !additiveSelectionRangesRef.current.length
      ) return;

      const wasEditable = editor.isEditable;
      if (!wasEditable) editor.setEditable(true, false);
      pendingReportReasonRef.current = "format";
      runAcrossTextSelectionRanges((chain) => {
        switch (detail.key) {
          case "underline":
          case "strike":
          case "superscript":
          case "subscript":
            return detail.value ? chain.setMark(detail.key) : chain.unsetMark(detail.key);
          case "fontWeight":
            return detail.value === "bold" ? chain.setBold() : chain.unsetBold();
          case "fontStyle":
            return detail.value === "italic" ? chain.setItalic() : chain.unsetItalic();
          case "fontSize":
            return chain.setMark("textStyle", { fontSize: `${Number(detail.value) || 14}px` });
          case "fontFamily":
            return detail.value
              ? chain.setFontFamily(String(detail.value))
              : chain.unsetFontFamily();
          case "textColor":
            return detail.value ? chain.setMark("textStyle", { templateRole: null }).setColor(String(detail.value)) : chain.setMark("textStyle", { templateRole: null }).unsetColor();
          case "textHighlightColor":
            return detail.value
              ? chain.setMark("highlight", {
                  color: String(detail.value),
                  vidyaScope: "explicit",
                })
              : chain.unsetHighlight();
          case "lineSpacing":
          case "paragraphIndent":
          case "firstLineIndent":
          case "tabSize":
            return chain.updateAttributes("paragraph", { [detail.key]: paragraphValue(detail.key, detail.value) })
              .updateAttributes("heading", { [detail.key]: paragraphValue(detail.key, detail.value) });
          case "textAlign":
            return chain.setTextAlign(String(detail.value));
        }
      });
      if (!wasEditable) editor.setEditable(false, false);
      publishTextSelection();
      scheduleContentReport(editor, "format");
    };
    window.addEventListener("vidya:apply-inline-text-format", applyFormat);
    return () => window.removeEventListener("vidya:apply-inline-text-format", applyFormat);
  }, [
    editor,
    nodeId,
    publishTextSelection,
    runAcrossTextSelectionRanges,
    scheduleContentReport,
  ]);

  useEffect(() => {
    if (!editor) return;
    const syncContent = () => {
      if (editor.isDestroyed) return;
      const nextContent = initialContent || "";
      if (!contentSyncRef.current.shouldApply(nextContent, () => editor.getHTML(), editor.view.composing)) return;
      // Templates normalize HTML when echoing an edit. Replacing an equivalent
      // document would erase the stored field marks after its last letter is
      // deleted, so the next keystroke could belong to the neighbouring field.
      const nextDocument = createDocument(nextContent, editor.schema, RICH_TEXT_PARSE_OPTIONS);
      if (sameRichTextDocument(nextDocument, editor.state.doc)) return;
      const previousSelection = editor.state.selection;
      editor.commands.setContent(nextDocument.content, { emitUpdate: false, parseOptions: RICH_TEXT_PARSE_OPTIONS });
      if (editable) {
        const maximumPosition = Math.max(1, editor.state.doc.content.size);
        editor.commands.setTextSelection({
          from: Math.min(previousSelection.from, maximumPosition),
          to: Math.min(previousSelection.to, maximumPosition),
        });
      }
      scheduleContentReport(editor, "layout");
    };
    syncContent();
    // Allow the keyboard's final composition event to reach ProseMirror first.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const compositionEnded = () => { timer = setTimeout(syncContent, 0); };
    const element = editor.view.dom;
    element.addEventListener("compositionend", compositionEnded);
    return () => {
      clearTimeout(timer);
      element.removeEventListener("compositionend", compositionEnded);
    };
  }, [editor, editable, initialContent, scheduleContentReport]);

  useEffect(() => {
    const element = editor?.view.dom as HTMLElement | undefined;
    if (!editor || !element) return;
    const markPaste = () => { pendingReportReasonRef.current = "paste"; };
    element.addEventListener("paste", markPaste, true);
    return () => {
      element.removeEventListener("paste", markPaste, true);
    };
  }, [editor]);

  // Use the current field's callbacks without reattaching pointer and keyboard
  // listeners whenever the parent passes a new onBlur function.
  const exitToObject = useEffectEvent((owner: HTMLElement, id: string) => {
    hideToolbar();
    clearOwnedTextSelection();
    onBlur?.();
    useCanvasStore.setState(state => ({ nodes: state.nodes.map(node => ({ ...node, selected: node.id === id })), selectedNodeIds: [id], selectedEdgeIds: [] }));
    // Text-tab table selection otherwise immediately re-enters the editor.
    if (tableCellText) useUIStore.setState({ tableTextCell: null, activeTextSelection: null, propertiesTab: "specific" });
    owner.focus({ preventScroll: true });
  });

  useEffect(() => {
    const element = editor?.view.dom as HTMLElement | undefined;
    if (!editor || !element) return;

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      // Ctrl/Cmd-click on a source link is navigation, not additive text selection.
      if ((event.target as Element).closest("a[href]")) {
        suppressAdditiveClickRef.current = false;
        return;
      }
      if (event.ctrlKey || event.metaKey) {
        cancelAnimationFrame(suppressAdditiveClickFrameRef.current);
        suppressAdditiveClickFrameRef.current = 0;
        suppressAdditiveClickRef.current = true;
        // Own the complete additive-selection gesture. Letting this pointer
        // continue into the card/canvas can end text editing and immediately
        // clear every retained range.
        event.preventDefault();
        event.stopPropagation();
        clearAdditiveOnPointerUpRef.current = false;
        const { from, to, empty } = editor.state.selection;
        const browserRanges = browserTextSelectionRanges(editor);
        const baseRanges = additiveSelectionRangesRef.current.length
          ? additiveSelectionRangesRef.current
          : browserRanges.length
            ? browserRanges
            : empty ? [] : [{ from, to }];
        const anchorPosition = editor.view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        })?.pos ?? null;
        additivePointerRef.current = {
          baseRanges,
          anchorPosition,
          currentPosition: anchorPosition,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
        };
        editor.commands.focus(undefined, { scrollIntoView: false });
        element.setPointerCapture?.(event.pointerId);
        // Paint the retained range before drawing the new active range.
        if (baseRanges.length) commitAdditiveSelectionRanges(baseRanges);
        return;
      }
      cancelAnimationFrame(suppressAdditiveClickFrameRef.current);
      suppressAdditiveClickFrameRef.current = 0;
      suppressAdditiveClickRef.current = false;
      additivePointerRef.current = null;
      // Removing decorations synchronously can replace the pointer's text-node
      // target before the browser finishes its native click/drag selection.
      clearAdditiveOnPointerUpRef.current =
        additiveSelectionRangesRef.current.length > 0;
    };

    const onPointerMove = (event: PointerEvent) => {
      const pending = additivePointerRef.current;
      if (!pending || pending.pointerId !== event.pointerId) return;
      event.preventDefault();
      event.stopPropagation();
      const currentPosition = editor.view.posAtCoords({
        left: event.clientX,
        top: event.clientY,
      })?.pos ?? null;
      const dragged = !!pending
        && Math.hypot(
          event.clientX - pending.startX,
          event.clientY - pending.startY
        ) >= 3;
      pending.currentPosition = currentPosition ?? pending.currentPosition;
      if (
        !dragged
        || pending.anchorPosition == null
        || pending.currentPosition == null
        || pending.anchorPosition === pending.currentPosition
      ) return;
      editor.commands.setTextSelection({
        from: Math.min(pending.anchorPosition, pending.currentPosition),
        to: Math.max(pending.anchorPosition, pending.currentPosition),
      });
    };

    const onPointerUp = (event: PointerEvent) => {
      const pending = additivePointerRef.current;
      if (!pending || pending.pointerId !== event.pointerId) return;
      event.preventDefault();
      event.stopPropagation();
      additivePointerRef.current = null;
      clearAdditiveOnPointerUpRef.current = false;
      const endPosition = editor.view.posAtCoords({
        left: event.clientX,
        top: event.clientY,
      })?.pos ?? pending.currentPosition;
      const dragged = Math.hypot(
        event.clientX - pending.startX,
        event.clientY - pending.startY
      ) >= 3;
      const { from, to, empty } = editor.state.selection;
      const dragRange =
        dragged
        && pending.anchorPosition != null
        && endPosition != null
        && pending.anchorPosition !== endPosition
          ? { from: pending.anchorPosition, to: endPosition }
          : null;
      const ranges = resolveRichTextAdditiveSelectionRanges({
        baseRanges: pending.baseRanges,
        browserRanges: browserTextSelectionRanges(editor),
        editorRange: empty ? null : { from, to },
        dragRange,
        maximumPosition: editor.state.doc.content.size,
      });
      if (ranges.length) commitAdditiveSelectionRanges(ranges);
      if (element.hasPointerCapture?.(event.pointerId)) {
        element.releasePointerCapture(event.pointerId);
      }
      // Pointer events and click are separate event streams. React Flow uses
      // the click that follows pointerup to toggle a Ctrl/Cmd-clicked node out
      // of the selection. Keep the guard alive through that synthesized click.
      cancelAnimationFrame(suppressAdditiveClickFrameRef.current);
      suppressAdditiveClickFrameRef.current = requestAnimationFrame(() => {
        suppressAdditiveClickFrameRef.current = 0;
        suppressAdditiveClickRef.current = false;
      });
    };

    const onPointerCancel = (event: PointerEvent) => {
      const pending = additivePointerRef.current;
      if (!pending || pending.pointerId !== event.pointerId) return;
      event.stopPropagation();
      additivePointerRef.current = null;
      clearAdditiveOnPointerUpRef.current = false;
      suppressAdditiveClickRef.current = false;
      cancelAnimationFrame(suppressAdditiveClickFrameRef.current);
      suppressAdditiveClickFrameRef.current = 0;
      if (pending.baseRanges.length) {
        commitAdditiveSelectionRanges(pending.baseRanges);
      }
      if (element.hasPointerCapture?.(event.pointerId)) {
        element.releasePointerCapture(event.pointerId);
      }
    };

    const onClick = (event: MouseEvent) => {
      if (!suppressAdditiveClickRef.current) return;
      suppressAdditiveClickRef.current = false;
      cancelAnimationFrame(suppressAdditiveClickFrameRef.current);
      suppressAdditiveClickFrameRef.current = 0;
      event.preventDefault();
      event.stopPropagation();
    };

    const onDocumentPointerUp = () => {
      if (additivePointerRef.current) {
        // This capture listener runs before the editor's pointerup listener.
        // Clear the click guard on the next frame only if no click consumes it.
        cancelAnimationFrame(suppressAdditiveClickFrameRef.current);
        suppressAdditiveClickFrameRef.current = requestAnimationFrame(() => {
          suppressAdditiveClickFrameRef.current = 0;
          suppressAdditiveClickRef.current = false;
        });
        return;
      }
      if (!clearAdditiveOnPointerUpRef.current) return;
      clearAdditiveOnPointerUpRef.current = false;
      // Wait until the browser has completed a normal (non-additive)
      // selection before removing the old retained decorations.
      requestAnimationFrame(() => {
        if (!editor.isDestroyed) clearAdditiveSelectionRanges();
      });
    };

    const onBeforeInput = () => clearAdditiveSelectionRanges();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        clearAdditiveSelectionRanges();
        const owner = element.closest<HTMLElement>('.react-flow__node[data-id]');
        if (owner?.dataset.id) {
          event.preventDefault();
          event.stopPropagation();
          const id = owner.dataset.id;
          pendingTemplateEdits.flush(contentSyncRef.current);
          editor.commands.blur();
          exitToObject(owner, id);
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
        clearAdditiveSelectionRanges();
      }
    };

    element.addEventListener("pointerdown", onPointerDown, true);
    element.addEventListener("pointermove", onPointerMove, true);
    element.addEventListener("pointerup", onPointerUp, true);
    element.addEventListener("pointercancel", onPointerCancel, true);
    document.addEventListener("pointerup", onDocumentPointerUp, true);
    window.addEventListener("click", onClick, true);
    element.addEventListener("beforeinput", onBeforeInput, true);
    element.addEventListener("keydown", onKeyDown, true);
    return () => {
      const pending = additivePointerRef.current;
      if (
        pending
        && element.hasPointerCapture?.(pending.pointerId)
      ) {
        element.releasePointerCapture(pending.pointerId);
      }
      element.removeEventListener("pointerdown", onPointerDown, true);
      element.removeEventListener("pointermove", onPointerMove, true);
      element.removeEventListener("pointerup", onPointerUp, true);
      element.removeEventListener("pointercancel", onPointerCancel, true);
      document.removeEventListener("pointerup", onDocumentPointerUp, true);
      window.removeEventListener("click", onClick, true);
      element.removeEventListener("beforeinput", onBeforeInput, true);
      element.removeEventListener("keydown", onKeyDown, true);
      cancelAnimationFrame(suppressAdditiveClickFrameRef.current);
      suppressAdditiveClickFrameRef.current = 0;
      suppressAdditiveClickRef.current = false;
    };
  }, [
    clearAdditiveSelectionRanges,
    commitAdditiveSelectionRanges,
    editor,
  ]);

  useEffect(() => {
    if (
      editable
      && isOnlySelectedNode
    ) return;
    clearAdditiveSelectionRanges();
  }, [clearAdditiveSelectionRanges, editable, isOnlySelectedNode]);

  useEffect(() => {
    const element = editor?.view.dom as HTMLElement | undefined;
    if (!editor || !element) return;
    const applyTextTool = (event: Event) => {
      const detail = (event as CustomEvent<TextToolAction>).detail;
      if (!detail) return;
      if (detail.type === "sutra-entries") { event.stopPropagation(); detail.onResult(sutraOccurrences(editor.state.doc)); return; }
      if (detail.type === "set-sutra-meaning") {
        event.stopPropagation();
        const ownerId = element.closest<HTMLElement>('.react-flow__node[data-id]')?.dataset.id;
        const state = useCanvasStore.getState();
        const owner = state.nodes.find(item => item.id === ownerId);
        if (!owner || state.selectedNodeIds.length !== 1 || state.selectedNodeIds[0] !== ownerId || owner.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === owner.data.layerId && layer.locked) || useUIStore.getState().presentationMode) { detail.onResult("Select the editable cell again."); return; }
        const entry = sutraOccurrences(editor.state.doc).find(item => item.from === detail.entry.from && item.to === detail.entry.to && item.text === detail.entry.text);
        if (!entry) { detail.onResult("The text changed. Reopen Add/edit sūtrārtha to select it again."); return; }
        const marks = editor.state.doc.resolve(entry.to).nodeBefore?.marks.filter(mark => mark.type.name !== "link").map(mark => mark.toJSON()) ?? [];
        const textStyle = marks.find(mark => mark.type === "textStyle")?.attrs ?? {};
        const scale = Math.max(50, Math.min(100, detail.meaningScale));
        const meaningMarks = [...marks.filter(mark => mark.type !== "textStyle"), { type: "textStyle", attrs: { ...textStyle, fontSize: sutraMeaningFontSize(textStyle.fontSize, scale), sutraMeaning: true, sutraMeaningScale: scale } }];
        const meaning = detail.meaning.trim();
        const wasEditable = editor.isEditable;
        state.pushHistory();
        pendingReportReasonRef.current = "input";
        if (!wasEditable) editor.setEditable(true, false);
        const range = { from: entry.to, to: entry.meaning?.to ?? entry.to };
        const update = editor.chain();
        if (meaning) update.insertContentAt(range, [detail.meaningPosition === "beside" ? { type: "text", text: " — ", marks } : { type: "hardBreak" }, { type: "text", text: meaning, marks: meaningMarks }, ...(entry.meaning && editor.state.doc.resolve(entry.meaning.to).nodeBefore?.type.name === "hardBreak" && entry.meaning.to < editor.state.doc.resolve(entry.to).end() ? [{ type: "hardBreak" }] : [])]);
        else update.deleteRange(range);
        update.command(({ tr }) => { tr.setStoredMarks(null); return true; }).run();
        if (!wasEditable) editor.setEditable(false, false);
        savedSelectionRef.current = { from: editor.state.selection.from, to: editor.state.selection.to };
        publishTextSelection(); detail.onResult(); return;
      }
      const wasEditable = editor.isEditable;
      if (!wasEditable) {
        if (detail.type !== "insert-sutra" || !detail.allowInactive) return;
        const ownerId = element.closest<HTMLElement>('.react-flow__node[data-id]')?.dataset.id;
        const state = useCanvasStore.getState();
        const owner = state.nodes.find(item => item.id === ownerId);
        if (!owner || state.selectedNodeIds.length !== 1 || state.selectedNodeIds[0] !== ownerId || owner.data.locked || state.board?.accessRole === "viewer" || state.layers.some(layer => layer.id === owner.data.layerId && layer.locked) || useUIStore.getState().presentationMode) return;
        editor.setEditable(true, false);
      }
      event.stopPropagation();
      const chain = editor.chain();
      const selection = wasEditable ? savedSelectionRef.current : { from: Math.max(1, editor.state.doc.content.size - 1), to: Math.max(1, editor.state.doc.content.size - 1) };
      if (selection) chain.setTextSelection(selection);
      if (detail.type === "insert-sutra") {
        pendingReportReasonRef.current = "input";
        const precedingMeaning = sutraOccurrences(editor.state.doc).find(entry => entry.meaning?.to === (selection?.from ?? editor.state.selection.from));
        const marks = (precedingMeaning ? editor.state.doc.resolve(precedingMeaning.to).nodeBefore?.marks ?? [] : editor.state.storedMarks ?? editor.state.doc.resolve(selection?.from ?? editor.state.selection.from).marks())
          .filter(mark => mark.type.name !== "link").map(mark => mark.toJSON());
        const range = selection ?? editor.state.selection;
        const position = editor.state.doc.resolve(range.from);
        const sutraLink = (node: typeof position.nodeBefore) => node?.marks.find(mark => mark.type.name === "link" && /^https:\/\/ashtadhyayi\.com\/sutraani\//.test(String(mark.attrs.href)))?.attrs.href;
        const before = sutraLink(position.nodeBefore);
        const after = sutraLink(position.nodeAfter);
        const betweenLinks = range.from === range.to && !(before && before === after);
        const delimiter = detail.delimiter ?? ", ";
        const textStyle = marks.find(mark => mark.type === "textStyle")?.attrs ?? {};
        const meaningMarks = [...marks.filter(mark => mark.type !== "textStyle"), { type: "textStyle", attrs: { ...textStyle, fontSize: sutraMeaningFontSize(textStyle.fontSize, detail.meaningScale ?? 80), sutraMeaning: true, sutraMeaningScale: detail.meaningScale ?? 80 } }];
        chain.insertContent([
          ...(betweenLinks && (before || precedingMeaning) && delimiter ? [{ type: "text", text: delimiter, marks }] : []),
          { type: "text", text: detail.value, marks: [...marks, { type: "link", attrs: { href: detail.href, target: "_blank", rel: "noopener noreferrer" } }] },
          ...(detail.meaning ? [detail.meaningPosition === "beside" ? { type: "text", text: " — ", marks } : { type: "hardBreak" }, { type: "text", text: detail.meaning, marks: meaningMarks }] : []),
          ...(betweenLinks && after && delimiter ? [{ type: "text", text: delimiter, marks }] : []),
        ]);
        chain.command(({ tr }) => { tr.setStoredMarks(marks.map(mark => editor.schema.mark(mark.type, mark.attrs))); return true; });
      } else if (detail.type === "insert") {
        pendingReportReasonRef.current = "input";
        const appearance = normalizeSymbolAppearance(detail.appearance);
        if (hasVisibleSymbolStyle(appearance, detail.semanticId)) {
          const stickerTextColor = defaultEnclosedSymbolTextColor(appearance);
          chain.insertContent({
            type: "text",
            text: detail.value,
            marks: [
              {
                type: "symbolStyle",
                attrs: { ...appearance, semanticId: detail.semanticId ?? null },
              },
              ...(stickerTextColor
                ? [{ type: "textStyle", attrs: { color: stickerTextColor } }]
                : []),
            ],
          });
        } else {
          chain.insertContent(detail.value);
        }
      } else if (detail.type === "symbol-style") {
        const targetSelection = selection ?? editor.state.selection;
        if (targetSelection.from === targetSelection.to) return;
        pendingReportReasonRef.current = "format";
        chain.setMark("symbolStyle", normalizeSymbolAppearance(detail.appearance));
      } else if (detail.type === "clear-symbol-style") {
        pendingReportReasonRef.current = "format";
        chain.unsetMark("symbolStyle");
      } else if (detail.type === "script") {
        pendingReportReasonRef.current = "format";
        const mark = detail.style === "superscript" ? "superscript" : "subscript";
        const opposite = detail.style === "superscript" ? "subscript" : "superscript";
        chain.unsetMark(opposite).toggleMark(mark);
      } else {
        pendingReportReasonRef.current = "format";
        chain.unsetMark("superscript").unsetMark("subscript");
      }
      const keepToolFocus = detail.type === "symbol-style"
        || detail.type === "clear-symbol-style"
        || detail.type === "insert-sutra";
      if (keepToolFocus || !wasEditable) chain.run();
      else chain.focus(undefined, { scrollIntoView: false }).run();
      if (!wasEditable) editor.setEditable(false, false);
      savedSelectionRef.current = {
        from: editor.state.selection.from,
        to: editor.state.selection.to,
      };
      publishTextSelection();
    };
    element.addEventListener(TEXT_TOOL_EVENT, applyTextTool);
    return () => element.removeEventListener(TEXT_TOOL_EVENT, applyTextTool);
  }, [editor, publishTextSelection]);

  useEffect(() => {
    if (!editor) return;
    const wasEditable = previousEditableRef.current;
    previousEditableRef.current = editable;
    if (editor.isEditable !== editable) editor.setEditable(editable, false);
    if (editable) {
      if (valueInput) return;
      const frame = requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        // Advancing a lookup destination activates its editor without transferring
        // keyboard focus. A direct click in the editor still enters text normally.
        if (!initialFocusPoint && document.activeElement?.closest("[data-sutra-lookup]")) {
          scheduleContentReport(editor, "layout");
          return;
        }
        let position = initialFocusPoint
          ? editor.view.posAtCoords({ left: initialFocusPoint.clientX, top: initialFocusPoint.clientY })
          : null;
        if (initialFocusPoint?.textOffset !== undefined) {
          let offset = initialFocusPoint.textOffset; let found = false;
          editor.state.doc.descendants((node, pos) => {
            if (found || !node.isText) return;
            if (offset <= node.nodeSize) { position = { pos: pos + offset, inside: pos }; found = true; }
            else offset -= node.nodeSize;
          });
        }
        if (selectAllOnEntryRef.current || initialFocusPoint?.selection === "all") {
          selectAllOnEntryRef.current = false;
          editor.chain().selectAll().focus(undefined, { scrollIntoView: false }).run();
        } else if (position && initialFocusPoint?.selection === "word") {
          const resolved = editor.state.doc.resolve(position.pos);
          const text = resolved.parent.textContent;
          const segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
          const segment = [...segmenter.segment(text)].find(part => part.isWordLike && part.index <= resolved.parentOffset && part.index + part.segment.length >= resolved.parentOffset);
          editor.chain().setTextSelection(segment ? { from: resolved.start() + segment.index, to: resolved.start() + segment.index + segment.segment.length } : position.pos).focus(undefined, { scrollIntoView: false }).run();
        } else if (position) {
          editor.chain()
            .setTextSelection(position.pos)
            .focus(undefined, { scrollIntoView: false })
            .run();
        } else {
          editor.commands.focus("end", { scrollIntoView: false });
        }
        scheduleContentReport(editor, "layout");
      });
      return () => cancelAnimationFrame(frame);
    } else {
      // All passive reports share one queue with input/font/resize reports.
      scheduleContentReport(editor, wasEditable ? "blur" : "layout");
      const frame = requestAnimationFrame(() => {
        if (editor.isDestroyed) return;
        hideToolbar();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [editor, editable, hideToolbar, initialFocusPoint, scheduleContentReport, valueInput]);

  // Whole-object alignment: when the inspector changes blockAlign, apply it to
  // EVERY paragraph so it overrides any per-paragraph alignment. Skip the first
  // run so loaded per-paragraph formatting isn't clobbered on mount.
  useEffect(() => {
    if (!editor) return;
    if (alignFirstRun.current) {
      alignFirstRun.current = false;
      alignRef.current = blockAlign;
      return;
    }
    if (blockAlign === alignRef.current) return;
    alignRef.current = blockAlign;
    if (!blockAlign) return;

    const wasEditable = editor.isEditable;
    if (!wasEditable) editor.setEditable(true, false);
    pendingReportReasonRef.current = "format";
    editor.chain().selectAll().setTextAlign(blockAlign).run();
    if (!wasEditable) {
      editor.setEditable(false, false);
    } else {
      requestAnimationFrame(() => editor.commands.focus());
    }
    // Persist the change
    onChange(editor.getHTML());
    scheduleContentReport(editor, "format");
  }, [editor, blockAlign, onChange, reportContentSize, scheduleContentReport]);

  useLayoutEffect(() => {
    if (!editor) return;
    const measurementKeyChanged = hasMeasuredPresentationRef.current
      && previousMeasurementKeyRef.current !== measurementKey;
    const previousMeasurementWidth = previousMeasurementWidthRef.current;
    const measurementWidthChanged = hasMeasuredPresentationRef.current
      && typeof measurementWidth === "number"
      && (
        typeof previousMeasurementWidth !== "number"
        || Math.abs(previousMeasurementWidth - measurementWidth) > 1
      );
    previousMeasurementKeyRef.current = measurementKey;
    previousMeasurementWidthRef.current = measurementWidth;
    hasMeasuredPresentationRef.current = true;
    const reason: ContentResizeReason = measurementKeyChanged
      ? "format"
      : measurementWidthChanged
        ? "fit"
        : "layout";
    scheduleContentReport(editor, reason);
  }, [editor, editable, measurementKey, measurementWidth, scheduleContentReport]);

  useEffect(() => {
    if (!editor) return;
    let active = true;
    void textMeasurementFontsReady().then(() => {
      if (active) scheduleContentReport(editor, "layout");
    });
    return () => { active = false; };
  }, [editor, scheduleContentReport]);

  useEffect(() => {
    const element = editor?.view.dom as HTMLElement | undefined;
    if (!editor || !element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      scheduleContentReport(editor, "layout");
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [editor, scheduleContentReport]);

  const updateToolbar = useCallback(() => {
    if (!editor || !isOnlySelectedNode) { hideToolbar(); return; }
    // Numeric inputs need keyboard focus without losing the selected text or
    // unmounting their toolbar when ProseMirror emits its blur transaction.
    if (toolbarRef.current?.contains(document.activeElement)) return;
    const { state, view } = editor;
    const { from, to } = state.selection;
    savedSelectionRef.current = { from, to };
    const selectedRanges = currentTextSelectionRanges();
    if (!canShowInlineTextToolbar({
      nodeId,
      selectedNodeIds: useCanvasStore.getState().selectedNodeIds,
      editorEditable: editor.isEditable,
      editorFocused: editor.isFocused || !!toolbarRef.current,
      hasTextSelection: selectedRanges.length > 0 || (propertiesOpen && !valueInput),
    })) {
      hideToolbar();
      return;
    }
    publishTextSelection();
    // A docked or hidden toolbar needs the selected style, but no floating
    // coordinates. Measuring the caret forces a layout on every transaction.
    if (dockedToolbar || (propertiesOpen && !valueInput && nodeId)) {
      setAnchor(null);
      return;
    }
    const lastRange = selectedRanges[selectedRanges.length - 1] ?? { from, to };
    const start = view.coordsAtPos(lastRange.from);
    const end   = view.coordsAtPos(lastRange.to);
    // Keep the toolbar nearest to the most recently added range.
    setAnchor({
      top:  Math.min(start.top, end.top),
      bottom: Math.max(start.bottom, end.bottom),
      left: (start.left + end.right) / 2,
    });
  }, [
    currentTextSelectionRanges,
    editor,
    hideToolbar,
    nodeId,
    publishTextSelection,
    isOnlySelectedNode,
    dockedToolbar,
    propertiesOpen,
    valueInput,
  ]);

  useEffect(() => {
    if (!editor) return;
    // Tiptap emits transaction for selection changes as well as typing.
    editor.on("transaction", updateToolbar);
    const frame = requestAnimationFrame(updateToolbar);
    return () => { cancelAnimationFrame(frame); editor.off("transaction", updateToolbar); };
  }, [editor, updateToolbar, dockedToolbar]);

  // Measure the toolbar and place its BOTTOM fully above the selection top,
  // so it never covers the highlighted words. Skips when manually dragged.
  useLayoutEffect(() => {
    if (!anchor || drag || dockedToolbar) return;
    const h = toolbarRef.current?.offsetHeight ?? 40;
    const w = toolbarRef.current?.offsetWidth ?? 620;
    const above = anchor.top - h - TOOLBAR_GAP;
    setAutoTop(above >= 8 ? above : Math.max(8, Math.min(window.innerHeight - h - 8, anchor.bottom + TOOLBAR_GAP)));
    setAutoLeft(Math.max(w / 2 + 8, Math.min(window.innerWidth - w / 2 - 8, anchor.left)));
  }, [anchor, drag, dockedToolbar, showColors, showFonts, showHighlights, showLink, showSizes]);

  // ── Dragging the toolbar ──
  const onGripDown = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = toolbarRef.current?.getBoundingClientRect();
    if (!rect) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    dragState.current = { sx: e.clientX, sy: e.clientY, ox: rect.left, oy: rect.top };
    setDrag({ top: rect.top, left: rect.left });
  }, []);

  const onGripMove = useCallback((e: React.PointerEvent) => {
    const d = dragState.current;
    if (!d) return;
    e.preventDefault();
    const width = toolbarRef.current?.offsetWidth ?? 0;
    const height = toolbarRef.current?.offsetHeight ?? 0;
    setDrag({
      left: Math.max(8, Math.min(window.innerWidth - width - 8, d.ox + (e.clientX - d.sx))),
      top: Math.max(8, Math.min(window.innerHeight - height - 8, d.oy + (e.clientY - d.sy))),
    });
  }, []);

  const onGripUp = useCallback((e: React.PointerEvent) => {
    if (!dragState.current) return;
    dragState.current = null;
    try { (e.target as Element).releasePointerCapture(e.pointerId); } catch {}
  }, []);

  const applySelectionCommand = useCallback((
    command: (chain: RichTextCommandChain) => RichTextCommandChain,
    preservedRanges: readonly RichTextSelectionRange[] = []
  ) => {
    if (!editor) return false;
    pendingReportReasonRef.current = "format";
    const ranges = resolveRichTextFormattingRanges({
      currentRanges: currentTextSelectionRanges(),
      preservedRanges,
      maximumPosition: editor.state.doc.content.size,
    });
    if (!ranges.length && tableCellText && editor.isEditable) return command(editor.chain().selectAll().focus(undefined, { scrollIntoView: false })).run();
    if (!ranges.length && (valueInput || editor.isEditable)) return command(editor.chain().focus()).run();
    return applyRichTextCommandAcrossRanges(editor, ranges, command);
  }, [currentTextSelectionRanges, editor, valueInput, tableCellText]);

  const applyPickerSelectionCommand = useCallback((
    command: (chain: RichTextCommandChain) => RichTextCommandChain
  ) => applySelectionCommand(command, pickerSelectionRangesRef.current), [
    applySelectionCommand,
  ]);

  const toggleInlineMark = useCallback((markName: string) => {
    if (!editor) return;
    const state = selectedMarkValue(
      editor,
      markName,
      undefined,
      currentTextSelectionRanges()
    );
    applySelectionCommand((chain) => state === "present"
      ? chain.unsetMark(markName)
      : chain.setMark(markName));
  }, [applySelectionCommand, currentTextSelectionRanges, editor]);

  const toggleBold = useCallback(() => toggleInlineMark("bold"), [toggleInlineMark]);
  const toggleItalic = useCallback(() => toggleInlineMark("italic"), [toggleInlineMark]);
  const toggleUnderline = useCallback(() => toggleInlineMark("underline"), [toggleInlineMark]);

  useEffect(() => {
    if (!editor || !editable || !tableCellText) return;
    const element = editor.view.dom;
    const handleCellBold = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !editor.isEditable
        || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey
        || event.key.toLowerCase() !== "b") return;
      const ranges = currentTextSelectionRanges();
      // Ordinary text selections keep TipTap's native shortcut. A cell caret
      // and retained selections use the same scope as the cell's Bold button.
      if (!editor.state.selection.empty && additiveSelectionRangesRef.current.length === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      const state = selectedMarkValue(editor, "bold", undefined,
        ranges.length ? ranges : [{ from: 0, to: editor.state.doc.content.size }]);
      const caret = ranges.length === 0 && editor.state.selection.empty
        ? editor.state.selection.from : null;
      applySelectionCommand(chain => {
        const formatted = state === "present" ? chain.unsetMark("bold") : chain.setMark("bold");
        if (caret === null) return formatted;
        // Formatting the whole cell must not leave its contents selected:
        // continue typing at the original caret with the new bold state.
        const restored = formatted.setTextSelection(caret);
        return state === "present" ? restored.unsetMark("bold") : restored.setMark("bold");
      });
    };
    element.addEventListener("keydown", handleCellBold, true);
    return () => element.removeEventListener("keydown", handleCellBold, true);
  }, [applySelectionCommand, currentTextSelectionRanges, editable, editor, tableCellText]);

  const toggleSuperscript = useCallback(() => {
    if (!editor) return;
    const state = selectedMarkValue(
      editor,
      "superscript",
      undefined,
      currentTextSelectionRanges()
    );
    applySelectionCommand((chain) => {
      const cleared = chain.unsetMark("subscript");
      return state === "present"
        ? cleared.unsetMark("superscript")
        : cleared.setMark("superscript");
    });
  }, [applySelectionCommand, currentTextSelectionRanges, editor]);
  const toggleSubscript = useCallback(() => {
    if (!editor) return;
    const state = selectedMarkValue(
      editor,
      "subscript",
      undefined,
      currentTextSelectionRanges()
    );
    applySelectionCommand((chain) => {
      const cleared = chain.unsetMark("superscript");
      return state === "present"
        ? cleared.unsetMark("subscript")
        : cleared.setMark("subscript");
    });
  }, [applySelectionCommand, currentTextSelectionRanges, editor]);
  const alignLeft = useCallback(() => {
    applySelectionCommand((chain) => chain.setTextAlign("left"));
  }, [applySelectionCommand]);
  const alignCenter = useCallback(() => {
    applySelectionCommand((chain) => chain.setTextAlign("center"));
  }, [applySelectionCommand]);
  const alignRight = useCallback(() => {
    applySelectionCommand((chain) => chain.setTextAlign("right"));
  }, [applySelectionCommand]);
  const clearFormatting = useCallback(() => {
    applySelectionCommand((chain) => chain.command(resetInlineFormatting(true)));
  }, [applySelectionCommand]);

  const closeLinkEditor = useCallback(() => {
    linkDialogOpenRef.current = false;
    setShowLink(false);
    requestAnimationFrame(() => {
      const selection = linkTargetSelectionRef.current ?? savedSelectionRef.current;
      const chain = editor?.chain();
      if (selection) chain?.setTextSelection(selection);
      chain?.focus(undefined, { scrollIntoView: false }).run();
    });
  }, [editor]);

  const openLinkEditor = useCallback(() => {
    if (!editor) return;
    if (currentTextSelectionRanges().length > 1) {
      toast.info("Choose one text range for a link", {
        description: "Other formatting can be applied to every retained range at once.",
      });
      return;
    }
    linkDialogOpenRef.current = true;
    const savedSelection = savedSelectionRef.current ?? {
      from: editor.state.selection.from,
      to: editor.state.selection.to,
    };
    editor.commands.setTextSelection(savedSelection);
    const editing = editor.isActive("link");
    if (editing) editor.commands.extendMarkRange("link");
    const targetSelection = {
      from: editor.state.selection.from,
      to: editor.state.selection.to,
    };
    linkTargetSelectionRef.current = targetSelection;
    savedSelectionRef.current = targetSelection;
    setLinkEditing(editing);
    setLinkText(editor.state.doc.textBetween(targetSelection.from, targetSelection.to, " "));
    setLinkHref(editing ? String(editor.getAttributes("link").href ?? "") : "");
    setTextColorPickerOpen(false);
    setHighlightPickerOpen(false);
    setShowFonts(false);
    setShowSizes(false);
    setShowLink(true);
  }, [
    currentTextSelectionRanges,
    editor,
    setHighlightPickerOpen,
    setTextColorPickerOpen,
  ]);

  const applyLink = useCallback(() => {
    if (!editor) return;
    const displayText = normalizeLinkDisplayText(linkText);
    if (!displayText) {
      toast.error("Enter display text", {
        description: "This is the text that will appear on the canvas.",
      });
      linkTextInputRef.current?.focus();
      return;
    }
    const href = normalizeLinkHref(linkHref);
    if (!href) {
      toast.error("Enter a valid link", {
        description: "Use a web address, email link, phone link, or an app-relative path.",
      });
      linkHrefInputRef.current?.focus();
      return;
    }

    const target = linkTargetSelectionRef.current ?? savedSelectionRef.current;
    if (!target) return;
    const selectedText = editor.state.doc.textBetween(target.from, target.to, " ");
    pendingReportReasonRef.current = "format";
    let linkedSelection = target;
    if (displayText !== selectedText || target.from === target.to) {
      let inheritedMarks = editor.state.doc.resolve(target.from).marks();
      let foundText = false;
      editor.state.doc.nodesBetween(target.from, target.to, (node) => {
        if (foundText || !node.isText) return;
        inheritedMarks = node.marks;
        foundText = true;
      });
      const marks = inheritedMarks
        .filter((mark) => mark.type.name !== "link")
        .map((mark) => mark.toJSON());
      marks.push({ type: "link", attrs: { href } });
      linkedSelection = { from: target.from, to: target.from + displayText.length };
      editor.chain()
        .setTextSelection(target)
        .insertContent({ type: "text", text: displayText, marks })
        .setTextSelection(linkedSelection)
        .run();
    } else {
      editor.chain().setTextSelection(target).setLink({ href }).run();
    }
    savedSelectionRef.current = linkedSelection;
    linkTargetSelectionRef.current = linkedSelection;
    closeLinkEditor();
    toast.success(linkEditing ? "Link updated" : "Link added");
  }, [closeLinkEditor, editor, linkEditing, linkHref, linkText]);

  const removeLink = useCallback(() => {
    if (!editor) return;
    const target = linkTargetSelectionRef.current ?? savedSelectionRef.current;
    if (!target) return;
    pendingReportReasonRef.current = "format";
    editor.chain().setTextSelection(target).unsetLink().run();
    savedSelectionRef.current = target;
    closeLinkEditor();
    toast.success("Link removed");
  }, [closeLinkEditor, editor]);

  const useFormatPainter = useCallback(() => {
    if (!editor) return;
    if (!inlineFormatPainter) {
      setInlineFormatPainter(captureInlineFormat(editor, blockAlign));
      toast.success("Formatting copied", {
        description: "Select the target text and click the brush again.",
      });
      return;
    }

    applySelectionCommand((chain) => {
      let next = chain.command(resetInlineFormatting(false));
      if (inlineFormatPainter.bold) next = next.setBold();
      if (inlineFormatPainter.italic) next = next.setItalic();
      if (inlineFormatPainter.strike) next = next.setStrike();
      if (inlineFormatPainter.underline) next = next.setUnderline();
      if (inlineFormatPainter.superscript) next = next.setMark("superscript");
      if (inlineFormatPainter.subscript) next = next.setMark("subscript");
      if (inlineFormatPainter.fontSize) {
        next = next.setMark("textStyle", { fontSize: inlineFormatPainter.fontSize });
      }
      if (inlineFormatPainter.fontFamily) {
        next = next.setFontFamily(inlineFormatPainter.fontFamily);
      }
      if (inlineFormatPainter.textColor) {
        next = next.setMark("textStyle", { templateRole: null }).setColor(inlineFormatPainter.textColor);
      }
      if (inlineFormatPainter.highlightColor) {
        next = next.setMark("highlight", {
          color: inlineFormatPainter.highlightColor,
          vidyaScope: "explicit",
        });
      }
      return next.setTextAlign(inlineFormatPainter.textAlign);
    });
    setInlineFormatPainter(null);
    toast.success("Formatting applied");
  }, [
    applySelectionCommand,
    blockAlign,
    editor,
    inlineFormatPainter,
    setInlineFormatPainter,
  ]);

  const openSymbolTools = useCallback((tab?: "sutras") => {
    const target = editor?.view.dom as HTMLElement | undefined;
    if (!target) return;
    target.dispatchEvent(new CustomEvent(OPEN_TEXT_TOOL_EVENT, {
      bubbles: true,
      detail: { tab },
    }));
  }, [editor]);

  const chooseCustomTextColor = useCallback((color: string) => {
    applyPickerSelectionCommand((chain) => chain.setMark("textStyle", { templateRole: null }).setColor(color));
    setSettings({
      customTextColors: rememberCustomColor(customTextColors, color),
    });
    setTextColorPickerOpen(false);
  }, [
    applyPickerSelectionCommand,
    customTextColors,
    setSettings,
    setTextColorPickerOpen,
  ]);

  const chooseCustomHighlightColor = useCallback((color: string) => {
    applyPickerSelectionCommand((chain) => chain.setMark("highlight", {
      color,
      vidyaScope: "explicit",
    }));
    setSettings({
      customHighlightColors: rememberCustomColor(customHighlightColors, color),
    });
    setHighlightPickerOpen(false);
  }, [
    applyPickerSelectionCommand,
    customHighlightColors,
    setHighlightPickerOpen,
    setSettings,
  ]);

  const availableTextColors = editor ? explicitTextColors(editor) : [];

  const closeColorReplace = useCallback(() => {
    colorReplaceDialogOpenRef.current = false;
    setShowColorReplace(false);
    requestAnimationFrame(() => {
      editor?.commands.focus(undefined, { scrollIntoView: false });
    });
  }, [editor]);

  const openColorReplace = useCallback(() => {
    if (!editor) return;
    const colors = explicitTextColors(editor);
    if (!colors.length) {
      toast.info("No explicit text colors in this shape", {
        description: "Color some words first, then you can replace that color everywhere.",
      });
      return;
    }
    const selected = selectedMarkValue(
      editor,
      "textStyle",
      "color",
      resolveRichTextFormattingRanges({
        currentRanges: currentTextSelectionRanges(),
        preservedRanges: pickerSelectionRangesRef.current,
        maximumPosition: editor.state.doc.content.size,
      })
    );
    const source = selected && selected !== "mixed"
      ? colors.find((color) =>
          comparableRichTextColor(color) === comparableRichTextColor(selected))
        ?? colors[0]
      : colors[0];
    const target = comparableRichTextColor(source) === comparableRichTextColor("#ef4444")
      ? "#2878ff"
      : "#ef4444";
    setReplaceFromColor(source);
    setReplaceToColor(target);
    setTextColorPickerOpen(false);
    colorReplaceDialogOpenRef.current = true;
    setShowColorReplace(true);
  }, [currentTextSelectionRanges, editor, setTextColorPickerOpen]);

  const replaceTextColorThroughoutShape = useCallback(() => {
    if (!editor) return;
    const source = comparableRichTextColor(replaceFromColor);
    const target = comparableRichTextColor(replaceToColor);
    if (!source || !target) return;
    if (source === target) {
      toast.error("Choose a different replacement color");
      return;
    }

    const replacements: Array<{
      from: number;
      to: number;
      attributes: Record<string, unknown>;
    }> = [];
    let characterCount = 0;
    editor.state.doc.descendants((node, position) => {
      if (!node.isText) return;
      const textStyle = node.marks.find((mark) => mark.type.name === "textStyle");
      if (
        !textStyle
        || comparableRichTextColor(textStyle.attrs.color) !== source
      ) return;
      replacements.push({
        from: position,
        to: position + node.nodeSize,
        attributes: { ...textStyle.attrs, templateRole: null, color: replaceToColor },
      });
      characterCount += node.text?.length ?? 0;
    });

    if (!replacements.length) {
      toast.info("That color is no longer used in this shape");
      return;
    }

    const textStyleMark = editor.schema.marks.textStyle;
    let transaction = editor.state.tr;
    for (const replacement of replacements) {
      transaction = transaction.addMark(
        replacement.from,
        replacement.to,
        textStyleMark.create(replacement.attributes)
      );
    }
    pendingReportReasonRef.current = "format";
    editor.view.dispatch(transaction);
    setSettings({
      customTextColors: rememberCustomColor(customTextColors, replaceToColor),
    });
    closeColorReplace();
    toast.success("Text color replaced", {
      description: `${characterCount} character${characterCount === 1 ? "" : "s"} updated throughout this shape.`,
    });
  }, [
    closeColorReplace,
    customTextColors,
    editor,
    replaceFromColor,
    replaceToColor,
    setSettings,
  ]);

  const fontGroups = groupFontsByCategory(FONT_OPTIONS);
  const textColorSwatches = Array.from(new Set([
    ...legacyCustomColors,
    ...customTextColors,
  ]));
  const highlightColorSwatches = Array.from(new Set([
    ...legacyCustomColors,
    ...customHighlightColors,
  ]));
  const saveSiteColor = (color: string) => {
    updateAppSettings({ customColors: rememberCustomColor(customColors, color) });
  };
  const removeSiteColor = (color: string) => {
    updateAppSettings({ customColors: forgetCustomColor(customColors, color) });
  };

  const effectiveSelectionRanges = additiveSelectionRanges.length
    ? additiveSelectionRanges
    : undefined;
  // Read computed selection styles only for an editing surface. Display-only
  // cells have no text toolbar, and these reads can force browser layout.
  const formattingEditor = editable ? editor : null;
  const visibleFont = formattingEditor ? renderedSelectionFont(formattingEditor, effectiveSelectionRanges) : null;
  const selectedFontSize = visibleFont?.size ?? null;
  const selectedFamily = visibleFont?.family ?? null;
  const selectedColor = formattingEditor
    ? renderedSelectionTextColor(formattingEditor, effectiveSelectionRanges)
    : null;
  const selectedHighlight = formattingEditor
    ? selectedMarkValue(formattingEditor, "highlight", "color", effectiveSelectionRanges)
    : null;
  const currentFontSize = selectedFontSize === "mixed"
    ? null
    : selectedFontSize ? parseFloat(selectedFontSize) : formattingEditor?.getAttributes("textStyle").fontSize
      ? parseInt(String(formattingEditor.getAttributes("textStyle").fontSize)) : null;
  const currentFamily = selectedFamily === "mixed"
    ? null
    : selectedFamily ?? formattingEditor?.getAttributes("textStyle").fontFamily ?? null;
  const currentColor = selectedColor === "mixed"
    ? null
    : selectedColor ?? formattingEditor?.getAttributes("textStyle").color ?? null;
  const currentHighlight = selectedHighlight === "mixed"
    ? null
    : selectedHighlight ?? formattingEditor?.getAttributes("highlight").color ?? null;
  const capturedPickerTextColor = showColors
    ? pickerTextColorSnapshot
    : selectedColor;
  const capturedPickerHighlightColor = showHighlights
    ? pickerHighlightSnapshot
    : selectedHighlight;
  const textColorPickerValue = capturedPickerTextColor === "mixed"
    ? null
    : capturedPickerTextColor ?? currentColor;
  const highlightPickerValue = capturedPickerHighlightColor === "mixed"
    ? null
    : capturedPickerHighlightColor ?? currentHighlight;
  const boldState = formattingEditor
    ? selectedMarkValue(formattingEditor, "bold", undefined, effectiveSelectionRanges)
    : null;
  const italicState = formattingEditor
    ? selectedMarkValue(formattingEditor, "italic", undefined, effectiveSelectionRanges)
    : null;
  const underlineState = formattingEditor
    ? selectedMarkValue(formattingEditor, "underline", undefined, effectiveSelectionRanges)
    : null;
  const superscriptState = formattingEditor
    ? selectedMarkValue(formattingEditor, "superscript", undefined, effectiveSelectionRanges)
    : null;
  const subscriptState = formattingEditor
    ? selectedMarkValue(formattingEditor, "subscript", undefined, effectiveSelectionRanges)
    : null;
  const linkActive = formattingEditor?.isActive("link") ?? false;
  const openPopoversBelow = drag
    ? drag.top < window.innerHeight / 2
    : !!anchor && autoTop >= anchor.bottom;
  const scaleStyle: CSSProperties | undefined = getRichTextScaleStyle(renderedContentScale);
  const guideVerticalStyle: CSSProperties | undefined = !shapeTextFlow
    && Math.abs(renderedGuideVerticalOffset) > 0.01
    ? { position: "relative", top: `${renderedGuideVerticalOffset}px` }
    : undefined;
  const editorStyle = shapeTextFlow
    ? ({
        ...scaleStyle,
        "--shape-text-flow-left": shapeTextFlow.leftExclusion,
        "--shape-text-flow-right": shapeTextFlow.rightExclusion,
        "--shape-text-flow-offset": `${renderedFlowOffset}px`,
        "--shape-text-flow-horizontal-offset": `${renderedFlowHorizontalOffset}px`,
      } as CSSProperties)
    : {
        ...scaleStyle,
        ...guideVerticalStyle,
      };

  return (
    <>
      {mounted && editor && (anchor || (dockedToolbar && editable && isActiveEditor)) && (dockedToolbar || valueInput || !nodeId || !propertiesOpen) && createPortal(
        <div
          ref={toolbarRef}
          data-universal-text-tools="editor-toolbar"
          className={cn("nodrag nopan nowheel flex flex-wrap items-center gap-1", dockedToolbar ? "relative w-full min-w-0 flex-col items-stretch gap-2 text-foreground" : "fixed z-[9999] w-max max-w-[min(94vw,920px)] rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-2xl")}
          style={
            dockedToolbar ? undefined : drag
              ? { top: drag.top, left: drag.left }
              : { top: autoTop, left: autoLeft, transform: "translateX(-50%)" }
          }
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
        >
          {!!fieldLabels.length && <div role="group" aria-label="Field labels" className="flex w-full flex-wrap items-center gap-1 border-b pb-2">
            <span className="text-xs">Label: {editor.getAttributes("textStyle").fieldName || "None"}</span>
            {fieldLabels.map(label => <button key={label.id} type="button" aria-label={`Apply ${label.name} label`} aria-pressed={editor.getAttributes("textStyle").fieldLabel === label.id} onMouseDown={event => event.preventDefault()} onClick={() => applySelectionCommand(chain => chain.setMark("textStyle", { fieldLabel: label.id, fieldOwner: label.owner, fieldName: label.name, color: label.style.color, ...(label.style.fontSize ? { fontSize: label.style.fontSize } : {}), ...(label.style.fontFamily ? { fontFamily: label.style.fontFamily } : {}) }))} className="rounded border px-2 py-1 text-xs">{label.name}</button>)}
            <button type="button" onMouseDown={event => event.preventDefault()} onClick={() => applySelectionCommand(chain => chain.setMark("textStyle", { fieldLabel: null, fieldOwner: null, fieldName: null }))} className="px-2 text-xs">Remove label</button>
          </div>}
          {activeStyleTemplate && (
            <div role="group" aria-label="Assign text role" className="flex w-full flex-wrap items-center gap-1 border-b border-border pb-2">
              <span className="mr-1 text-[11px] font-medium">Apply role to selected text:</span>
              {activeStyleTemplate.roles.map(role => (
                <button
                  key={role.id}
                  type="button"
                  aria-label={`Assign ${role.name} role`}
                  aria-pressed={editor.getAttributes("textStyle").templateRole === role.id}
                  disabled={editor.state.selection.empty && !additiveSelectionRanges.length}
                  // Keep the editor selection alive while clicking a role.
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => applySelectionCommand(chain => chain.setMark("textStyle", { templateRole: role.id, color: role.color }))}
                  className={cn("flex min-h-8 max-w-52 items-center gap-1.5 rounded-md border border-border px-2 text-[11px] hover:bg-muted disabled:opacity-50", editor.getAttributes("textStyle").templateRole === role.id && "bg-primary/15 ring-1 ring-primary")}
                  title={`Apply ${role.name} from ${activeStyleTemplate.name} to the selected text`}
                >
                  <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border" style={{ backgroundColor: role.color }} />
                  <span className="truncate">{role.name}</span>
                </button>
              ))}
              <button
                type="button"
                disabled={editor.state.selection.empty && !additiveSelectionRanges.length}
                onMouseDown={event => event.preventDefault()}
                onClick={() => applySelectionCommand(chain => chain.setMark("textStyle", { templateRole: null }))}
                className="min-h-8 rounded-md px-2 text-[11px] hover:bg-muted disabled:opacity-50"
                title="Remove the shared role and keep the current color"
              >Remove role</button>
            </div>
          )}
          {activeSampleTemplate && <Button type="button" size="sm" variant="outline" disabled={editor.state.selection.empty} onMouseDown={event => {
            event.preventDefault();
            const { from, to } = editor.state.selection;
            if (from === to) return;
            const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
            const width = range?.getBoundingClientRect().width ?? 220;
            sampleTagOpen.current = true;
            const anchor = window.getSelection()?.anchorNode;
            const element = anchor instanceof Element ? anchor : anchor?.parentElement;
            const css = element ? getComputedStyle(element) : null;
            setSampleTagSelection({ from, to, width: Math.max(100, Math.min(1200, width / useCanvasStore.getState().viewport.zoom + 24)), format: css ? {
              color: css.color, fontSize: parseFloat(css.fontSize), fontFamily: css.fontFamily,
              bold: Number(css.fontWeight) >= 600, italic: css.fontStyle === "italic", underline: css.textDecorationLine.includes("underline"),
            } : {} });
          }}>Label selected text</Button>}
          {/* Dragging is only useful for a floating toolbar. */}
          {!dockedToolbar && <div
            title="Drag to move"
            onPointerDown={onGripDown}
            onPointerMove={onGripMove}
            onPointerUp={onGripUp}
            className="flex h-8 w-5 cursor-move items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
          >
            <GripVertical className="h-4 w-4" />
          </div>}

          <div hidden={!!dockedToolbar} className="mx-0.5 h-4 w-px bg-border/70" />

          {additiveSelectionRanges.length > 1 && (
            <>
              <span
                className="rounded-md bg-primary/12 px-2 py-1 text-[10px] font-semibold text-primary"
                title="Formatting applies to every retained text range. Click normally to start over."
              >
                {additiveSelectionRanges.length} selections
              </span>
              <div hidden={!!dockedToolbar} className="mx-0.5 h-4 w-px bg-border/70" />
            </>
          )}

          <TextToolGroup docked={!!dockedToolbar} label="Character">
          {/* Inline marks */}
          <FormatButton active={boldState === "present"} mixed={boldState === "mixed"} onAction={toggleBold} title="Bold"><b className="text-xs">B</b></FormatButton>
          <FormatButton active={italicState === "present"} mixed={italicState === "mixed"} onAction={toggleItalic} title="Italic"><i className="text-xs">I</i></FormatButton>
          <FormatButton active={underlineState === "present"} mixed={underlineState === "mixed"} onAction={toggleUnderline} title="Underline"><u className="text-xs">U</u></FormatButton>
          <FormatButton active={editor.isActive("strike")} onAction={() => toggleInlineMark("strike")} title="Strikethrough"><s className="text-xs">S</s></FormatButton>
          <FormatButton active={superscriptState === "present"} mixed={superscriptState === "mixed"} onAction={toggleSuperscript} title="Superscript"><span className="text-xs">x<sup>2</sup></span></FormatButton>
          <FormatButton active={subscriptState === "present"} mixed={subscriptState === "mixed"} onAction={toggleSubscript} title="Subscript"><span className="text-xs">x<sub>2</sub></span></FormatButton>

          {!dockedToolbar && <div hidden={!!dockedToolbar} className="mx-0.5 h-4 w-px bg-border/70" />}

          </TextToolGroup>
          <TextToolGroup docked={!!dockedToolbar} label="Lists">
            <FormatButton active={editor.isActive("bulletList")} onAction={() => { pendingReportReasonRef.current = "format"; applySelectionCommand(chain => chain.toggleBulletList()); }} title="Bulleted list"><List className="h-4 w-4" /><span className="ml-1 text-xs">Bullets</span></FormatButton>
            <FormatButton active={editor.isActive("orderedList")} onAction={() => { pendingReportReasonRef.current = "format"; applySelectionCommand(chain => chain.toggleOrderedList()); }} title="Numbered list"><ListOrdered className="h-4 w-4" /><span className="ml-1 text-xs">Numbering</span></FormatButton>
          </TextToolGroup>
          <TextToolGroup docked={!!dockedToolbar} label="Paragraph">
          {/* Alignment */}
          <FormatButton active={editor.isActive({ textAlign: "left" })} onAction={alignLeft} title="Left"><AlignLeft className="h-4 w-4" /></FormatButton>
          <FormatButton active={editor.isActive({ textAlign: "center" })} onAction={alignCenter} title="Center"><AlignCenter className="h-4 w-4" /></FormatButton>
          <FormatButton active={editor.isActive({ textAlign: "right" })} onAction={alignRight} title="Right"><AlignRight className="h-4 w-4" /></FormatButton>
          <FormatButton active={editor.isActive({ textAlign: "justify" })} onAction={() => applySelectionCommand(chain => chain.setTextAlign("justify"))} title="Justify"><span className="text-xs">☰</span></FormatButton>

          {!dockedToolbar && <div hidden={!!dockedToolbar} className="mx-0.5 h-4 w-px bg-border/70" />}

          {dockedToolbar && <><div className="w-full" /><span className="mr-1 text-[10px] text-muted-foreground">Line spacing</span></>}
          <Input type="number" aria-label="Line spacing" title="Line spacing" min={1} max={4} step="any" className="h-8 w-16 px-1 text-[11px]" key={String(paragraphValue("lineSpacing", editor.state.selection.$from.parent.attrs.lineSpacing))} defaultValue={paragraphValue("lineSpacing", editor.state.selection.$from.parent.attrs.lineSpacing)} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={event => { const value = paragraphValue("lineSpacing", event.currentTarget.value); applySelectionCommand(chain => chain.updateAttributes("paragraph", { lineSpacing: value }).updateAttributes("heading", { lineSpacing: value })); }} />
          <FormatButton active={false} onAction={() => applySelectionCommand(chain => chain.command(adjustParagraphIndent(-1)))} title="Decrease indent (Ctrl/Cmd+[)"><IndentDecrease className="h-4 w-4" /></FormatButton>
          <FormatButton active={false} onAction={() => applySelectionCommand(chain => chain.command(adjustParagraphIndent(1)))} title="Increase indent (Ctrl/Cmd+])"><IndentIncrease className="h-4 w-4" /></FormatButton>

          {dockedToolbar && <div className="grid w-full grid-cols-2 gap-2">{(["paragraphIndent", "firstLineIndent", "tabSize"] as const).map(key => {
            const spec = PARAGRAPH_FIELDS[key];
            return <label key={key} className="text-[10px] text-muted-foreground">{spec.label}<Input type="number" aria-label={spec.label} min={spec.min} max={spec.max} step={spec.step}
              className="mt-1 h-8 text-xs" key={String(paragraphValue(key, editor.state.selection.$from.parent.attrs[key]))} defaultValue={paragraphValue(key, editor.state.selection.$from.parent.attrs[key])}
              onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
              onBlur={event => { const value = paragraphValue(key, event.currentTarget.value); if (value !== paragraphValue(key, editor.state.selection.$from.parent.attrs[key])) applySelectionCommand(chain => chain.updateAttributes("paragraph", { [key]: value }).updateAttributes("heading", { [key]: value })); }} /></label>;
          })}</div>}
          </TextToolGroup>
          <TextToolGroup docked={!!dockedToolbar} label="Font & size" first>
          {dockedToolbar && <p className="w-full text-xs" aria-label="Current text font">{selectedFamily === "mixed" ? "Mixed fonts" : currentFamily ? fontFamilyLabel(currentFamily) : "Font unavailable"} · {selectedFontSize === "mixed" ? "Mixed sizes" : currentFontSize != null ? `${currentFontSize} px` : "Size unavailable"}</p>}
          {/* Font family */}
          <div className={dockedToolbar ? "contents" : "relative"}>
            <button aria-label="Font family" title={currentFamily ?? "Font family"} aria-expanded={showFonts} onMouseDown={(e) => { e.preventDefault(); setShowFonts((v) => !v); setTextColorPickerOpen(false); setHighlightPickerOpen(false); setShowSizes(false); setShowLink(false); }}
              className="flex h-8 max-w-[140px] items-center gap-1 rounded-md border border-border px-2.5 text-[11px] hover:bg-muted">
              <span className="truncate" style={{ fontFamily: currentFamily ?? undefined }}>
                {selectedFamily === "mixed" ? "Mixed" : currentFamily ? fontFamilyLabel(currentFamily) : "Font"}
              </span>
              <span className="text-muted-foreground">▾</span>
            </button>
            {showFonts && (
              <div data-text-option-panel className={cn(
                dockedToolbar ? "order-last mt-2 max-h-80 w-full min-w-0 basis-full overflow-y-auto rounded border" : "absolute left-0 z-10 max-h-64 w-52 overflow-y-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-xl",
                !dockedToolbar && (openPopoversBelow ? "top-full mt-1" : "bottom-full mb-1")
              )}>
                {[...fontGroups.entries()].map(([cat, fonts]) => (
                  <div key={cat}>
                    <div className="sticky top-0 bg-muted px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">{cat}</div>
                    {fonts.map((f) => (
                      <button key={f.value} onMouseDown={(e) => {
                        e.preventDefault();
                        applySelectionCommand((chain) => chain.setFontFamily(f.value));
                        setShowFonts(false);
                      }} className="flex w-full items-center px-3 py-1.5 text-xs hover:bg-muted text-left"
                        style={{ fontFamily: f.value }}>
                        {f.label}
                      </button>
                    ))}
                  </div>
                ))}
                <button onMouseDown={(e) => { e.preventDefault(); applySelectionCommand((chain) => chain.unsetFontFamily()); setShowFonts(false); }}
                  className="w-full px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted text-left border-t border-border">
                  Default font
                </button>
              </div>
            )}
          </div>

          {/* Font size */}
          <Input type="number" aria-label="Font size" title="Font size" min={8} max={200} step="any" className="h-8 w-16 px-1 text-xs" key={String(currentFontSize)} defaultValue={currentFontSize ?? ""} placeholder={selectedFontSize === "mixed" ? "Mixed" : "Size"} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} onBlur={event => { const value = Number(event.currentTarget.value); if (event.currentTarget.value && Number.isFinite(value) && value !== currentFontSize) applySelectionCommand(chain => chain.setMark("textStyle", { fontSize: String(Math.max(8, Math.min(200, value))) + "px" })); }} />
          <button onMouseDown={(e) => {
            e.preventDefault();
            const cur = currentFontSize ?? 14;
            applySelectionCommand((chain) => chain.setMark("textStyle", {
              fontSize: `${Math.max(8, cur - 1)}px`,
            }));
          }} className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-xs hover:bg-muted">−</button>

          <div className={dockedToolbar ? "contents" : "relative"}>
            <button aria-label="Font size presets" aria-expanded={showSizes} onMouseDown={(e) => { e.preventDefault(); setShowSizes((v) => !v); setShowFonts(false); setTextColorPickerOpen(false); setHighlightPickerOpen(false); setShowLink(false); }}
              className={cn("flex h-8 items-center justify-center rounded-md border border-border px-2 text-xs hover:bg-muted", dockedToolbar ? "w-8" : selectedFontSize === "mixed" ? "w-14" : "w-10")}>
              {dockedToolbar ? "▾" : selectedFontSize === "mixed" ? "Mixed" : currentFontSize ?? "—"}
            </button>
            {showSizes && (
              <div data-text-option-panel className={cn(
                dockedToolbar ? "order-last mt-2 grid w-full basis-full grid-cols-5 gap-1 rounded border p-2" : "absolute left-1/2 z-10 grid w-40 -translate-x-1/2 grid-cols-4 gap-1 rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-xl",
                !dockedToolbar && (openPopoversBelow ? "top-full mt-1" : "bottom-full mb-1")
              )}>
                {SIZE_PRESETS.map((s) => (
                  <button key={s} onMouseDown={(e) => {
                    e.preventDefault();
                    applySelectionCommand((chain) => chain.setMark("textStyle", {
                      fontSize: `${s}px`,
                    }));
                    setShowSizes(false);
                  }} className={cn("rounded px-1 py-1 text-[11px] hover:bg-muted", currentFontSize === s && "bg-primary text-primary-foreground")}>
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button onMouseDown={(e) => {
            e.preventDefault();
            const cur = currentFontSize ?? 14;
            applySelectionCommand((chain) => chain.setMark("textStyle", {
              fontSize: `${Math.min(96, cur + 1)}px`,
            }));
          }} className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-xs hover:bg-muted">+</button>

          {!dockedToolbar && <div hidden={!!dockedToolbar} className="mx-0.5 h-4 w-px bg-border/70" />}

          </TextToolGroup>
          <TextToolGroup docked={!!dockedToolbar} label="Colour">
          {/* Text color */}
          <div className={dockedToolbar ? "contents" : "relative"}>
            <button
              type="button"
              aria-expanded={showColors}
              title={selectedColor === "mixed" ? "Text color: Mixed" : "Text color"}
              aria-label={selectedColor === "mixed" ? "Text color: Mixed" : "Text color"}
              onPointerDown={capturePickerSelectionRanges}
              onMouseDown={(event) => {
                event.preventDefault();
                const nextOpen = !showColors;
                setTextColorPickerOpen(nextOpen);
                if (!nextOpen) return;
                setHighlightPickerOpen(false);
                setShowFonts(false);
                setShowSizes(false);
                setShowLink(false);
              }}
              className={cn(
                "relative flex h-8 items-center justify-center rounded-md hover:bg-muted",
                dockedToolbar ? "gap-1.5 px-2 text-xs" : "w-8",
                selectedColor === "mixed" && "ring-1 ring-inset ring-primary/60 bg-primary/10"
              )}
            >
              <Palette className="h-4 w-4" />
              {dockedToolbar && "Text color"}
              <span
                className="absolute bottom-1 left-1 right-1 h-[2px] rounded-full"
                style={{ backgroundColor: currentColor ?? "#111827" }}
              />
            </button>
            {showColors && (
              <div
                data-app-color-picker="true"
                data-text-option-panel
                className={cn(
                  dockedToolbar ? "order-last mt-2 w-full min-w-0 basis-full rounded border p-2" : "absolute right-0 z-10 max-h-[min(70vh,36rem)] w-[min(20rem,calc(100vw-1rem))] overflow-y-auto rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-xl",
                  !dockedToolbar && (openPopoversBelow ? "top-full mt-2" : "bottom-full mb-2")
                )}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Text color
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      className="flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground"
                      onMouseDown={(event) => {
                        event.preventDefault();
                        openColorReplace();
                      }}
                    >
                      <RefreshCw className="h-3 w-3" />
                      Replace in shape
                    </button>
                    <button
                      type="button"
                      className="text-[10px] text-muted-foreground hover:text-foreground"
                      onMouseDown={(event) => {
                        event.preventDefault();
                        applyPickerSelectionCommand((chain) => chain.setMark("textStyle", { templateRole: null }).unsetColor());
                        setTextColorPickerOpen(false);
                      }}
                    >
                      Clear color
                    </button>
                  </div>
                </div>
                <ColorPickerPanel
                  compact={!!dockedToolbar}
                  value={textColorPickerValue ?? undefined}
                  mixed={capturedPickerTextColor === "mixed"}
                  extraColors={textColorSwatches}
                  savedColors={customColors}
                  onSaveColor={saveSiteColor}
                  onRemoveSavedColor={removeSiteColor}
                  showHeading={false}
                  selectionSafe
                  onChange={chooseCustomTextColor}
                />
              </div>
            )}
          </div>

          {/* Highlight color */}
          <div className={dockedToolbar ? "contents" : "relative"}>
            <button
              type="button"
              aria-expanded={showHighlights}
              title={selectedHighlight === "mixed" ? "Highlight: Mixed" : "Highlight color"}
              aria-label={selectedHighlight === "mixed" ? "Highlight: Mixed" : "Highlight color"}
              onPointerDown={capturePickerSelectionRanges}
              onMouseDown={(event) => {
                event.preventDefault();
                const nextOpen = !showHighlights;
                setHighlightPickerOpen(nextOpen);
                if (!nextOpen) return;
                setTextColorPickerOpen(false);
                setShowFonts(false);
                setShowSizes(false);
                setShowLink(false);
              }}
              className={cn(
                "relative flex h-8 items-center justify-center rounded-md hover:bg-muted",
                dockedToolbar ? "gap-1.5 px-2 text-xs" : "w-8",
                selectedHighlight === "mixed" && "ring-1 ring-inset ring-primary/60 bg-primary/10"
              )}
            >
              <Highlighter className="h-4 w-4" />
              {dockedToolbar && "Highlight"}
              <span
                className="absolute bottom-1 left-1 right-1 h-[3px] rounded-full"
                style={{ backgroundColor: currentHighlight ?? "#fde68a" }}
              />
            </button>
            {showHighlights && (
              <div
                data-app-color-picker="true"
                data-text-option-panel
                className={cn(
                  dockedToolbar ? "order-last mt-2 w-full min-w-0 basis-full rounded border p-2" : "absolute right-0 z-10 max-h-[min(70vh,36rem)] w-[min(20rem,calc(100vw-1rem))] overflow-y-auto rounded-lg border border-border bg-popover p-3 text-popover-foreground shadow-xl",
                  !dockedToolbar && (openPopoversBelow ? "top-full mt-2" : "bottom-full mb-2")
                )}
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Highlight
                  </span>
                  <button
                    type="button"
                    className="text-[10px] text-muted-foreground hover:text-foreground"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      applyPickerSelectionCommand((chain) => chain.unsetHighlight());
                      setHighlightPickerOpen(false);
                    }}
                  >
                    Clear highlight
                  </button>
                </div>
                <ColorPickerPanel
                  compact={!!dockedToolbar}
                  value={highlightPickerValue ?? "#fde68a"}
                  extraColors={highlightColorSwatches}
                  savedColors={customColors}
                  onSaveColor={saveSiteColor}
                  onRemoveSavedColor={removeSiteColor}
                  showHeading={false}
                  selectionSafe
                  onChange={chooseCustomHighlightColor}
                />
              </div>
            )}
          </div>

          </TextToolGroup>
          <TextToolGroup docked={!!dockedToolbar} label="Tools">
          {/* Clear formatting */}
          <FormatButton active={!!inlineFormatPainter} onAction={useFormatPainter}
            title={inlineFormatPainter ? "Apply copied formatting" : "Copy formatting"}>
            <Paintbrush className="h-4 w-4" />
            {dockedToolbar && <span className="ml-1">{inlineFormatPainter ? "Apply style" : "Copy style"}</span>}
          </FormatButton>
          <FormatButton
            onAction={() => openSymbolTools()}
            title="Insert symbols and scripts"
            textToolTrigger
          >
            <span className="text-sm font-semibold leading-none" aria-hidden="true">Ω</span>
            {dockedToolbar && <span className="ml-1">Symbols</span>}
          </FormatButton>
          <FormatButton onAction={() => openSymbolTools("sutras")} title="Look up sūtra" textToolTrigger>Sūtra</FormatButton>
          <button
            type="button"
            aria-expanded={showLink}
            aria-label={additiveSelectionRanges.length > 1
              ? "Links require one text selection"
              : linkActive ? "Edit link" : "Add link"}
            title={additiveSelectionRanges.length > 1
              ? "Links require one text selection"
              : linkActive ? "Edit link" : "Add link"}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (showLink) closeLinkEditor();
              else openLinkEditor();
            }}
            className={cn(
              "flex h-8 items-center justify-center gap-1 rounded-md px-2 text-xs hover:bg-muted",
              linkActive && "bg-primary/15 text-primary"
            )}
          >
            <Link2 className="h-4 w-4" />
            Link
          </button>
          <FormatButton onAction={clearFormatting} title="Clear formatting"><Eraser className="h-4 w-4" />{dockedToolbar && <span className="ml-1">Clear formatting</span>}</FormatButton>
          </TextToolGroup>
        </div>,
        dockedToolbar ?? document.body
      )}

      {mounted && editor && (
        <TextToolPanel host={dockedToolbar} open={showLink} onClose={closeLinkEditor}
          title={linkEditing ? "Edit link" : "Add link"} description="Keep or edit the selected text, then choose the page it opens. You can link a vārttika to its sūtra page."
          onOpenAutoFocus={event => { event.preventDefault(); requestAnimationFrame(() => { linkTextInputRef.current?.focus(); linkTextInputRef.current?.select(); }); }}>
            <form
              aria-label={linkEditing ? "Edit link" : "Add link"}
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                applyLink();
              }}
            >
              <div className="space-y-2">
                <Label htmlFor={`rich-text-link-text-${nodeId ?? "editor"}`}>
                  Display text
                </Label>
                <Input
                  ref={linkTextInputRef}
                  id={`rich-text-link-text-${nodeId ?? "editor"}`}
                  value={linkText}
                  onChange={(event) => setLinkText(event.target.value)}
                  placeholder="Text shown on the canvas"
                  autoComplete="off"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor={`rich-text-link-href-${nodeId ?? "editor"}`}>
                  Link / URL
                </Label>
                <Input
                  ref={linkHrefInputRef}
                  id={`rich-text-link-href-${nodeId ?? "editor"}`}
                  type="text"
                  inputMode="url"
                  value={linkHref}
                  onChange={(event) => setLinkHref(event.target.value)}
                  placeholder="https://example.com"
                  autoComplete="url"
                />
                <p className="text-xs text-muted-foreground">
                  Addresses without a protocol will use https:// automatically.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {linkEditing && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={removeLink}
                  >
                    <Unlink2 className="h-4 w-4" />
                    Remove link
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={closeLinkEditor}>
                  Cancel
                </Button>
                <Button type="submit">
                  {linkEditing ? "Update link" : "Add link"}
                </Button>
              </div>
            </form>
        </TextToolPanel>
      )}

      {mounted && editor && (
        <TextToolPanel host={dockedToolbar} open={showColorReplace} onClose={closeColorReplace}
          title="Replace text color throughout shape" description="Every explicitly colored word using the source color will change. Other text styling stays intact.">
            <div className="space-y-5">
              <section className="space-y-2">
                <Label>Color to replace</Label>
                <div
                  className="flex flex-wrap gap-2 rounded-lg border border-border bg-muted/30 p-3"
                  aria-label="Colors used in this shape"
                >
                  {availableTextColors.map((color) => (
                    <button
                      key={comparableRichTextColor(color) ?? color}
                      type="button"
                      aria-label={`Replace ${color}`}
                      title={color}
                      onClick={() => setReplaceFromColor(color)}
                      className={cn(
                        "flex h-9 items-center gap-2 rounded-md border bg-background px-2 font-mono text-[10px] transition-colors hover:border-primary/60",
                        comparableRichTextColor(replaceFromColor)
                          === comparableRichTextColor(color)
                          && "border-primary ring-2 ring-primary/20"
                      )}
                    >
                      <span
                        className="h-5 w-5 rounded border border-black/20 shadow-sm"
                        style={{ backgroundColor: color }}
                      />
                      {color}
                    </button>
                  ))}
                </div>
              </section>

              <section className="space-y-2">
                <Label>Replacement color</Label>
                <div className="rounded-lg border border-border p-3">
                  <ColorPickerPanel
                  compact={!!dockedToolbar}
                    value={replaceToColor}
                    extraColors={textColorSwatches}
                    savedColors={customColors}
                    onSaveColor={saveSiteColor}
                    onRemoveSavedColor={removeSiteColor}
                    showHeading={false}
                    onChange={setReplaceToColor}
                  />
                </div>
              </section>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={closeColorReplace}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={
                    !replaceFromColor
                    || comparableRichTextColor(replaceFromColor)
                      === comparableRichTextColor(replaceToColor)
                  }
                  onClick={replaceTextColorThroughoutShape}
                >
                  <RefreshCw className="h-4 w-4" />
                  Replace color
                </Button>
              </div>
            </div>
        </TextToolPanel>
      )}

      <div
        ref={richTextRootRef}
        data-board-link-color={boardLinkColor ?? undefined}
        data-fillable-card={isFillableCard ? "" : undefined}
        data-rich-text-editor="true"
        data-template-sample={activeSampleTemplate ? "" : undefined}
        onPointerDownCapture={event => {
          if ((event.target as Element).closest("a[href]")) event.stopPropagation();
        }}
        onClickCapture={event => {
          const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
          if (!link || (editable && !event.ctrlKey && !event.metaKey)) return;
          const href = normalizeLinkHref(link.getAttribute("href") || "");
          event.preventDefault();
          event.stopPropagation();
          if (href) window.open(href, "_blank", "noopener,noreferrer");
        }}
        className={cn(shapeTextFlow && "shape-text-flow-editor h-full w-full")}
        style={{ ...editorStyle, "--board-link-color": boardLinkColor ?? undefined } as CSSProperties}
      >
        <EditorContent
          editor={editor}
          aria-label={placeholder}
          data-rich-text-editor="true"
          className={cn(
            "[&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[1rem]",
            "[&_.ProseMirror]:leading-snug",
            !shapeTextFlow && "[&_.ProseMirror]:break-words",
            "[&_.ProseMirror_p]:m-0",
            shapeTextFlow && "h-full w-full [&_.ProseMirror]:h-full [&_.ProseMirror]:min-h-full [&_.ProseMirror]:overflow-hidden",
            !editable && "pointer-events-none select-none [&_.ProseMirror_a]:pointer-events-auto [&_.ProseMirror_a]:select-auto",
            // The inline template editor needs the clicked field's identity,
            // even while the surrounding rich text is read-only.
            !editable && templateText && "[&_[data-field-instance]]:pointer-events-auto",
            className
          )}
        />
      </div>
      {sampleTagSelection && editor && activeSampleTemplate && <SampleTagDialog editor={editor} template={activeSampleTemplate} selection={sampleTagSelection} onClose={() => {
        sampleTagOpen.current = false;
        setSampleTagSelection(null);
        editor.commands.focus();
      }} />}
    </>
  );
}
