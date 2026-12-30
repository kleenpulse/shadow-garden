import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { registry } from "@/lib/registry";

const ROOT = resolve(import.meta.dir, "../..");

const NEW_VITE_PROJECT: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  moduleDetection: ts.ModuleDetectionKind.Force,
  jsx: ts.JsxEmit.ReactJSX,
  types: [],
  strict: true,
  noUnusedLocals: true,
  noUnusedParameters: true,
  erasableSyntaxOnly: true,
  noFallthroughCasesInSwitch: true,
  verbatimModuleSyntax: true,
  allowImportingTsExtensions: true,
  skipLibCheck: true,
  noEmit: true,
  paths: { "@/*": [join(ROOT, "*")] },
};

const PROBES = [
  { name: "the environment of Node", code: 2591, source: "export const isDev = process.env.NODE_ENV;" },
  { name: "a timer with a type of Node", code: 2503, source: "export let timer: NodeJS.Timeout;" },
  { name: "an array function newer than ES2022", code: 2550, source: "export const sorted = [2, 1].toSorted();" },
  { name: "a name that nobody reads", code: 6133, source: "const unread = 1;\nexport {};" },
  { name: "a type imported as a value", code: 1484, source: 'import { ReactNode } from "react";\nexport type Child = ReactNode;' },
  { name: "a property declared in a constructor", code: 1294, source: "export class Store {\n  constructor(readonly name: string) {}\n}" },
].map((probe, index) => ({ ...probe, file: `${ROOT.replaceAll("\\", "/")}/scripts/registry/probe-${index}.ts` }));

const shipped = new Set(
  registry
    .filter((entry) => entry.kind !== "template")
    .flatMap((entry) => entry.variants)
    .map((variant) => variant.file.replace(/^@\//, ""))
    .filter((file) => /\.tsx?$/.test(file)),
);

const host = ts.createCompilerHost(NEW_VITE_PROJECT);
const sources = new Map(PROBES.map(({ file, source }) => [file, source]));
const { fileExists, readFile, getSourceFile } = host;
host.fileExists = (file) => sources.has(file) || fileExists(file);
host.readFile = (file) => sources.get(file) ?? readFile(file);
host.getSourceFile = (file, version, ...rest) => {
  const source = sources.get(file);
  return source === undefined ? getSourceFile(file, version, ...rest) : ts.createSourceFile(file, source, version);
};

const program = ts.createProgram([...[...shipped].map((file) => join(ROOT, file)), ...sources.keys()], NEW_VITE_PROJECT, host);
const found = ts.getPreEmitDiagnostics(program);
const blind = PROBES.filter(({ file, code }) => !found.some((one) => one.file?.fileName === file && one.code === code));
const faults = found.filter((one) => !sources.has(one.file?.fileName ?? ""));

for (const { name } of blind) console.error(`BLIND      ${name} is no longer found, so this check proves nothing`);
for (const { file, start, messageText, code } of faults) {
  const place = file ? `${relative(ROOT, file.fileName).replaceAll("\\", "/")}:${file.getLineAndCharacterOfPosition(start ?? 0).line + 1}` : "settings";
  console.error(`${place}  TS${code}  ${ts.flattenDiagnosticMessageText(messageText, " ").slice(0, 160)}`);
}
if (faults.length > 0) console.error(`\n${faults.length} places stop the build of a new Vite project`);
if (blind.length + faults.length > 0) process.exit(1);
console.log(`${shipped.size} shipped files build in a new Vite project, ${PROBES.length} probes caught.`);
