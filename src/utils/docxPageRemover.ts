import PizZip from 'pizzip';

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

function localNameOf(node: Node | null | undefined): string {
  if (!node || node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as Element;
  return (el.localName || el.nodeName.replace(/^[^:]+:/, '')).toLowerCase();
}

function getDirectChildElements(parent: Element, localName?: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const child = parent.childNodes[i];
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    if (!localName || localNameOf(el) === localName) {
      out.push(el);
    }
  }
  return out;
}

function getWordAttr(el: Element, attrLocalName: string): string {
  return (
    el.getAttributeNS(WORD_NS, attrLocalName) ||
    el.getAttribute(`w:${attrLocalName}`) ||
    el.getAttribute(attrLocalName) ||
    ''
  );
}

function isTruthyWordFlag(el: Element): boolean {
  const val = getWordAttr(el, 'val').trim().toLowerCase();
  return val !== '0' && val !== 'false' && val !== 'off';
}

function isExplicitPageBreakNode(node: Node): boolean {
  if (node.nodeType !== Node.ELEMENT_NODE) return false;
  const el = node as Element;
  const name = localNameOf(el);
  if (name === 'lastrenderedpagebreak') return true;
  if (name === 'br') {
    const brType = getWordAttr(el, 'type').trim().toLowerCase();
    return brType === 'page';
  }
  return false;
}

function hasPageBreakBefore(pEl: Element): boolean {
  if (localNameOf(pEl) !== 'p') return false;
  const pPr = getDirectChildElements(pEl, 'ppr')[0];
  if (!pPr) return false;
  const pbb = getDirectChildElements(pPr, 'pagebreakbefore')[0];
  return Boolean(pbb && isTruthyWordFlag(pbb));
}

function stripPageBreakBefore(pEl: Element): void {
  if (localNameOf(pEl) !== 'p') return;
  const pPr = getDirectChildElements(pEl, 'ppr')[0];
  if (!pPr) return;
  for (const pbb of getDirectChildElements(pPr, 'pagebreakbefore')) {
    pbb.parentNode?.removeChild(pbb);
  }
}

function hasNextPageSectionBreak(pEl: Element): boolean {
  if (localNameOf(pEl) !== 'p') return false;
  const pPr = getDirectChildElements(pEl, 'ppr')[0];
  if (!pPr) return false;
  const sectPr = getDirectChildElements(pPr, 'sectpr')[0];
  if (!sectPr) return false;
  const typeEl = getDirectChildElements(sectPr, 'type')[0];
  const typeVal = typeEl ? getWordAttr(typeEl, 'val').trim().toLowerCase() : '';
  return typeVal !== 'continuous';
}

function countDescendantPageBreaks(el: Element): number {
  let count = 0;
  const walk = (node: Element) => {
    for (let i = 0; i < node.childNodes.length; i += 1) {
      const child = node.childNodes[i];
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const childEl = child as Element;
      if (isExplicitPageBreakNode(childEl)) {
        count += 1;
      } else {
        walk(childEl);
      }
    }
  };
  walk(el);
  return count;
}

function elementHasVisibleContent(el: Element): boolean {
  const name = localNameOf(el);
  if (name === 't' || name === 'drawing' || name === 'pict' || name === 'object' || name === 'sym' || name === 'tab') {
    return true;
  }
  for (let i = 0; i < el.childNodes.length; i += 1) {
    const child = el.childNodes[i];
    if (child.nodeType === Node.ELEMENT_NODE && elementHasVisibleContent(child as Element)) {
      return true;
    }
  }
  return false;
}

function removeTrailingPageBreaksFromParagraph(pEl: Element): boolean {
  let removedAny = false;
  const runs = getDirectChildElements(pEl, 'r');
  for (let rIdx = runs.length - 1; rIdx >= 0; rIdx -= 1) {
    const run = runs[rIdx];
    const children = Array.from(run.childNodes);
    let stoppedOnContent = false;
    for (let cIdx = children.length - 1; cIdx >= 0; cIdx -= 1) {
      const ch = children[cIdx];
      if (ch.nodeType !== Node.ELEMENT_NODE) continue;
      const chEl = ch as Element;
      const ln = localNameOf(chEl);
      if (ln === 'rpr') continue;
      if (isExplicitPageBreakNode(chEl)) {
        chEl.parentNode?.removeChild(chEl);
        removedAny = true;
      } else {
        stoppedOnContent = true;
        break;
      }
    }
    const remainingNonPr = getDirectChildElements(run).filter((c) => localNameOf(c) !== 'rpr');
    if (remainingNonPr.length === 0) {
      run.parentNode?.removeChild(run);
    }
    if (stoppedOnContent) break;
  }
  return removedAny;
}

function ensurePageBreakBefore(doc: Document, pEl: Element): void {
  if (localNameOf(pEl) !== 'p') return;
  let pPr = getDirectChildElements(pEl, 'ppr')[0];
  if (!pPr) {
    pPr = doc.createElementNS(WORD_NS, 'w:pPr');
    pEl.insertBefore(pPr, pEl.firstChild);
  }
  if (!getDirectChildElements(pPr, 'pagebreakbefore')[0]) {
    const pbb = doc.createElementNS(WORD_NS, 'w:pageBreakBefore');
    pPr.appendChild(pbb);
  }
}

function insertPageBreakParagraphBefore(doc: Document, body: Element, refEl: Element): void {
  const p = doc.createElementNS(WORD_NS, 'w:p');
  const r = doc.createElementNS(WORD_NS, 'w:r');
  const br = doc.createElementNS(WORD_NS, 'w:br');
  br.setAttributeNS(WORD_NS, 'w:type', 'page');
  r.appendChild(br);
  p.appendChild(r);
  body.insertBefore(p, refEl);
}

export function computeRemainingOriginalPageIndices(
  totalOriginalPages: number,
  excludedOriginalIndices: number[]
): number[] {
  const excluded = new Set(excludedOriginalIndices);
  const kept: number[] = [];
  for (let i = 0; i < totalOriginalPages; i += 1) {
    if (!excluded.has(i)) kept.push(i);
  }
  return kept;
}

export interface RemoveDocxPagesResult {
  blob: Blob;
  originalPageCount: number;
  removedCount: number;
  appliedXmlPrune: boolean;
}

/**
 * Removes specific 0-based page indices from a .docx Blob by pruning OOXML
 * page segments matching docx-preview's page-break rules (w:br type="page",
 * w:lastRenderedPageBreak, w:pageBreakBefore, and non-continuous w:sectPr).
 */
export async function removePagesFromDocxBlob(
  docxBlob: Blob,
  excludedOriginalPageIndices: number[]
): Promise<RemoveDocxPagesResult> {
  const uniqueExcluded = Array.from(
    new Set(excludedOriginalPageIndices.filter((n) => Number.isInteger(n) && n >= 0))
  ).sort((a, b) => a - b);

  if (uniqueExcluded.length === 0) {
    return {
      blob: docxBlob,
      originalPageCount: 0,
      removedCount: 0,
      appliedXmlPrune: false,
    };
  }

  const excludedSet = new Set(uniqueExcluded);
  const buf = await docxBlob.arrayBuffer();
  const zip = new PizZip(buf);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    return {
      blob: docxBlob,
      originalPageCount: 0,
      removedCount: 0,
      appliedXmlPrune: false,
    };
  }

  const xmlText = docXmlFile.asText();
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return {
      blob: docxBlob,
      originalPageCount: 0,
      removedCount: 0,
      appliedXmlPrune: false,
    };
  }

  const body = doc.getElementsByTagNameNS('*', 'body')[0];
  if (!body) {
    return {
      blob: docxBlob,
      originalPageCount: 0,
      removedCount: 0,
      appliedXmlPrune: false,
    };
  }

  const bodyChildren = getDirectChildElements(body);
  // Keep body-level final <w:sectPr> intact
  const contentChildren = bodyChildren.filter((el) => localNameOf(el) !== 'sectpr');

  let currentPage = 0;
  let lastKeptPage: number | null = null;
  let needsBreakBeforeNextKeptElement = false;
  const keptBodyElements: Element[] = [];

  for (const child of contentChildren) {
    const tag = localNameOf(child);
    const startsNewPage = hasPageBreakBefore(child);
    if (startsNewPage) {
      currentPage += 1;
    }

    if (tag === 'p') {
      const breakCountInside = countDescendantPageBreaks(child);
      const sectionBreakAfter = hasNextPageSectionBreak(child);

      if (breakCountInside === 0) {
        const isExcluded = excludedSet.has(currentPage);
        if (isExcluded) {
          if (lastKeptPage !== null) {
            needsBreakBeforeNextKeptElement = true;
          }
          child.parentNode?.removeChild(child);
        } else {
          if (lastKeptPage === null && startsNewPage) {
            // New first page must not begin with an orphaned pageBreakBefore
            stripPageBreakBefore(child);
          } else if (needsBreakBeforeNextKeptElement && lastKeptPage !== null && currentPage > lastKeptPage) {
            if (!startsNewPage) {
              ensurePageBreakBefore(doc, child);
            }
            needsBreakBeforeNextKeptElement = false;
          }
          lastKeptPage = currentPage;
          keptBodyElements.push(child);
        }
      } else {
        // Paragraph contains 1+ inline page breaks inside runs (e.g. w:br type="page" / w:lastRenderedPageBreak)
        const startPageOfParagraph = currentPage;
        const pChildren = Array.from(child.childNodes);
        let keptAnyNonPrNode = false;
        let keptAnyPageInThisPara = false;
        let paraFirstKeptPage: number | null = null;

        for (const pChild of pChildren) {
          if (pChild.nodeType !== Node.ELEMENT_NODE) continue;
          const pChildEl = pChild as Element;
          const pChildTag = localNameOf(pChildEl);
          if (pChildTag === 'ppr') continue;

          if (pChildTag === 'r') {
            const runChildren = Array.from(pChildEl.childNodes);
            let runKeptSomething = false;

            for (const rNode of runChildren) {
              if (rNode.nodeType !== Node.ELEMENT_NODE) continue;
              const rEl = rNode as Element;
              if (localNameOf(rEl) === 'rpr') continue;

              if (isExplicitPageBreakNode(rEl)) {
                const prevPage = currentPage;
                currentPage += 1;
                const nextPage = currentPage;
                const prevExcluded = excludedSet.has(prevPage);
                const nextExcluded = excludedSet.has(nextPage);

                if (prevExcluded || nextExcluded) {
                  // Drop breaks touching an excluded page; if a later page is kept we'll restore 1 clean break
                  rEl.parentNode?.removeChild(rEl);
                  if (lastKeptPage !== null || keptAnyPageInThisPara) {
                    needsBreakBeforeNextKeptElement = true;
                  }
                } else {
                  runKeptSomething = true;
                  keptAnyNonPrNode = true;
                  keptAnyPageInThisPara = true;
                  needsBreakBeforeNextKeptElement = false;
                }
              } else {
                if (excludedSet.has(currentPage)) {
                  rEl.parentNode?.removeChild(rEl);
                  if (lastKeptPage !== null || keptAnyPageInThisPara) {
                    needsBreakBeforeNextKeptElement = true;
                  }
                } else {
                  if (paraFirstKeptPage === null) paraFirstKeptPage = currentPage;
                  runKeptSomething = true;
                  keptAnyNonPrNode = true;
                  keptAnyPageInThisPara = true;
                }
              }
            }

            if (!runKeptSomething) {
              pChildEl.parentNode?.removeChild(pChildEl);
            }
          } else {
            const subBreaks = countDescendantPageBreaks(pChildEl);
            if (excludedSet.has(currentPage)) {
              pChildEl.parentNode?.removeChild(pChildEl);
              if (lastKeptPage !== null || keptAnyPageInThisPara) {
                needsBreakBeforeNextKeptElement = true;
              }
            } else {
              if (paraFirstKeptPage === null) paraFirstKeptPage = currentPage;
              keptAnyNonPrNode = true;
              keptAnyPageInThisPara = true;
            }
            currentPage += subBreaks;
          }
        }

        const startPageKept = !excludedSet.has(startPageOfParagraph);
        if (!keptAnyNonPrNode && !startPageKept) {
          child.parentNode?.removeChild(child);
        } else {
          const effectivePage = paraFirstKeptPage ?? startPageOfParagraph;
          if (lastKeptPage === null && startsNewPage) {
            stripPageBreakBefore(child);
          } else if (
            needsBreakBeforeNextKeptElement &&
            lastKeptPage !== null &&
            effectivePage > lastKeptPage
          ) {
            if (!startsNewPage) {
              ensurePageBreakBefore(doc, child);
            }
            needsBreakBeforeNextKeptElement = false;
          }
          if (keptAnyPageInThisPara || startPageKept) {
            lastKeptPage = Math.max(lastKeptPage ?? 0, effectivePage);
          }
          keptBodyElements.push(child);
        }
      }

      if (sectionBreakAfter) {
        currentPage += 1;
      }
    } else {
      // Tables (w:tbl), content controls (w:sdt), etc.
      const subBreaks = countDescendantPageBreaks(child);
      if (excludedSet.has(currentPage)) {
        if (lastKeptPage !== null) {
          needsBreakBeforeNextKeptElement = true;
        }
        child.parentNode?.removeChild(child);
      } else {
        if (needsBreakBeforeNextKeptElement && lastKeptPage !== null && currentPage > lastKeptPage) {
          insertPageBreakParagraphBefore(doc, body, child);
          needsBreakBeforeNextKeptElement = false;
        }
        lastKeptPage = currentPage;
        keptBodyElements.push(child);
      }
      currentPage += subBreaks;
    }
  }

  const originalPageCount = currentPage + 1;

  // Clean up any trailing page breaks left on the very last kept paragraphs
  for (let i = keptBodyElements.length - 1; i >= 0; i -= 1) {
    const el = keptBodyElements[i];
    if (localNameOf(el) !== 'p') break;
    removeTrailingPageBreaksFromParagraph(el);
    if (elementHasVisibleContent(el)) {
      break;
    }
    // Remove empty break-only trailing paragraph left behind after deleting trailing page
    const pPr = getDirectChildElements(el, 'ppr')[0];
    const hasSect = Boolean(pPr && getDirectChildElements(pPr, 'sectpr')[0]);
    if (!hasSect && keptBodyElements.length > 1) {
      el.parentNode?.removeChild(el);
      keptBodyElements.pop();
    } else {
      break;
    }
  }

  // Ensure the very first kept paragraph has no leading pageBreakBefore
  if (keptBodyElements.length > 0 && localNameOf(keptBodyElements[0]) === 'p') {
    stripPageBreakBefore(keptBodyElements[0]);
  }

  const removedCount = uniqueExcluded.filter((idx) => idx < originalPageCount).length;
  if (removedCount === 0) {
    return {
      blob: docxBlob,
      originalPageCount,
      removedCount: 0,
      appliedXmlPrune: false,
    };
  }

  const updatedXml = new XMLSerializer().serializeToString(doc);
  zip.file('word/document.xml', updatedXml);
  const outBlob = zip.generate({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }) as Blob;

  return {
    blob: outBlob,
    originalPageCount,
    removedCount,
    appliedXmlPrune: true,
  };
}
