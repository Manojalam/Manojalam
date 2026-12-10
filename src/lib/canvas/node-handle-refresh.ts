/** React Flow measures fixed handles on mount. Only dynamic anchors need a refresh. */
export function needsAnchorHandleRefresh(previousKey: string | undefined, anchorKey: string): boolean {
  return previousKey === undefined ? anchorKey.length > 0 : previousKey !== anchorKey;
}
