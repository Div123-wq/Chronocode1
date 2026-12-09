export function createVsCodeUri(filePath: string, line?: number) {
  const pathSegments = filePath.replace(/\\/g, "/").split("/");
  const encodedPath = pathSegments
    .map((segment, index) =>
      index === 0 && /^[a-zA-Z]:$/.test(segment)
        ? segment
        : encodeURIComponent(segment),
    )
    .join("/");
  return `vscode://file/${encodedPath}${line === undefined ? "" : `:${line}`}`;
}
