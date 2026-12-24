import ts from "typescript";

const WEBGL_NAME = /^(experimental-)?webgl2?$/;

export function opensWebGL(fileName: string, text: string): boolean {
  if (!text.includes("webgl")) return false;
  const source = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  let namesWebGL = false;
  let asksForAnyContext = false;
  let opens = false;
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteralLike(node) && WEBGL_NAME.test(node.text)) namesWebGL = true;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "getContext"
    ) {
      const type = node.arguments[0];
      if (type && ts.isStringLiteralLike(type)) opens ||= WEBGL_NAME.test(type.text);
      else asksForAnyContext = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return opens || (namesWebGL && asksForAnyContext);
}
