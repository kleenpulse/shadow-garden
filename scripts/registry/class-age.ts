import ts from "typescript";
import { stripCssComments } from "../../lib/registry/strip-css-comments";

export type YoungClass = { word: string; since: string };

const SIZE = String.raw`\d.*|\[.+|\(.+|px|full|min|max|fit|auto|none|screen|[dsl]?v[wh]|lh|\d?x[sl]|sm|md|lg`;
const MASK = String.raw`\[.+|\(.+|none|[trblxy]-(from|to)-.+|(linear|radial|conic)(-.+)?|(size|position|type|origin)-.+|(no-)?repeat(-.+)?|(no-clip|clip-(border|content|padding|fill|stroke|view))|add|subtract|intersect|exclude|match|alpha|luminance|contain|cover|center|circle|ellipse|(top|bottom)(-(left|right))?|left|right|auto`;

const YOUNGER_THAN_4_0: [RegExp, string][] = [
  [/^(wrap-(anywhere|break-word|normal)|(col|row)-\d+|inset-shadow|text-shadow-.+|drop-shadow-(\w+-\d+|black|white|current|transparent|inherit)(\/.+)?)$/, "4.1"],
  [/^(bg-(size|position)-.+|(bg|object)-(top|bottom)-(left|right)|.+-(center|end)-safe|(self|items)-baseline-last)$/, "4.1"],
  [new RegExp(`^mask-(${MASK})$`), "4.1"],
  [/^((scroll-)?[mp]b[se]-.+|border-b[se](-.+)?|inset-(s|e|bs|be)-.+|(min-|max-)?h-lh|font-features-.+|.+-(mauve|olive|mist|taupe)-\d+(\/.+)?)$/, "4.2"],
  [new RegExp(`^(min-|max-)?(inline|block)-(${SIZE})(/.+)?$`), "4.2"],
  [/^(-(col|row)-[[(].+|((drop|inset)-)?shadow(-(2?xs|sm|md|lg|2?xl|inner))?\/.+)$/, "4.1"],
  [/^(@container-size(\/.+)?|scrollbar-(auto|thin|none|(gutter|thumb|track)-.+)|(zoom|tab)-(\d+|\[.+|\(.+))$/, "4.3"],
  [/^auto-(cols|rows)-\d+(\.\d+)?$/, "4.3.3"],
];

const VARIANTS_OF_4_1 = /^(not-|group-|peer-|has-|in-)*((any-)?pointer-(none|coarse|fine)|user-(in)?valid|inverted-colors|details-content|noscript)$/;

function pieces(word: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < word.length; i++) {
    if (word[i] === "[" || word[i] === "(") depth++;
    else if (word[i] === "]" || word[i] === ")") depth--;
    else if (word[i] === ":" && depth === 0) {
      out.push(word.slice(start, i));
      start = i + 1;
    }
  }
  return [...out, word.slice(start)];
}

function since(word: string, own: readonly string[]): string | undefined {
  const variants = pieces(word);
  const utility = (variants.pop() ?? "").replace(/^!|!$/g, "");
  const later = own.includes(utility)
    ? undefined
    : YOUNGER_THAN_4_0.find(([pattern]) => pattern.test(utility) || pattern.test(utility.replace(/^-/, "")))?.[1];
  if (later) return later;
  return variants.some((variant) => VARIANTS_OF_4_1.test(variant)) ? "4.1" : undefined;
}

function stringsOf(fileName: string, text: string): string[] {
  if (fileName.endsWith(".css")) {
    return [...stripCssComments(text).matchAll(/@apply\s+([^;}]+)/g)].map(([, words]) => words);
  }
  const source = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const strings: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      strings.push(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return strings;
}

export function youngClasses(fileName: string, text: string, own: readonly string[] = []): YoungClass[] {
  const found = new Map<string, string>();
  for (const word of stringsOf(fileName, text).flatMap((words) => words.split(/\s+/))) {
    const version = since(word, own);
    if (version) found.set(word, version);
  }
  return [...found].map(([word, version]) => ({ word, since: version }));
}
