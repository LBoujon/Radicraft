export type LatexSvgResult = {
  viewBox: string;
  widthEx: number;
  heightEx: number;
  innerSvg: string;
  error?: string;
};

type MathDoc = {
  convert(tex: string, opts?: { display?: boolean }): unknown;
};

let enginePromise: Promise<{ doc: MathDoc; adaptor: { innerHTML(node: unknown): string } }> | null = null;
const renderCache = new Map<string, LatexSvgResult>();

async function loadMathJax() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const [
        { mathjax },
        { TeX },
        { SVG },
        { liteAdaptor },
        { RegisterHTMLHandler },
        { AllPackages },
      ] = await Promise.all([
        import('mathjax-full/js/mathjax.js'),
        import('mathjax-full/js/input/tex.js'),
        import('mathjax-full/js/output/svg.js'),
        import('mathjax-full/js/adaptors/liteAdaptor.js'),
        import('mathjax-full/js/handlers/html.js'),
        import('mathjax-full/js/input/tex/AllPackages.js'),
      ]);
      const adaptor = liteAdaptor();
      RegisterHTMLHandler(adaptor);
      const tex = new TeX({ packages: AllPackages });
      const svg = new SVG({ fontCache: 'none' });
      const doc = mathjax.document('', { InputJax: tex, OutputJax: svg }) as unknown as MathDoc;
      return { doc, adaptor };
    })();
  }
  return enginePromise;
}

export function getCachedLatexSvg(rawTex: string): LatexSvgResult | undefined {
  return renderCache.get(rawTex.trim());
}

export async function renderLatexToSvgAsync(rawTex: string): Promise<LatexSvgResult> {
  const tex = rawTex.trim();
  if (!tex) {
    return { viewBox: '0 0 100 40', widthEx: 2, heightEx: 1, innerSvg: '' };
  }
  const hit = renderCache.get(tex);
  if (hit) return hit;

  try {
    const { doc, adaptor } = await loadMathJax();
    const node = doc.convert(tex, { display: true });
    const html = adaptor.innerHTML(node);
    const svgMatch = html.match(/<svg([^>]*)>([\s\S]*?)<\/svg>/i);
    if (!svgMatch) {
      return { viewBox: '0 0 100 40', widthEx: 4, heightEx: 1.5, innerSvg: '', error: 'No se pudo generar SVG.' };
    }
    const attrs = svgMatch[1];
    const innerSvg = svgMatch[2];
    const vbMatch = attrs.match(/viewBox="([^"]+)"/i);
    const wMatch = attrs.match(/width="([\d.]+)ex"/i);
    const hMatch = attrs.match(/height="([\d.]+)ex"/i);
    const result: LatexSvgResult = {
      viewBox: vbMatch?.[1] ?? '0 0 1000 500',
      widthEx: wMatch ? parseFloat(wMatch[1]) : 6,
      heightEx: hMatch ? parseFloat(hMatch[1]) : 2,
      innerSvg,
    };
    renderCache.set(tex, result);
    return result;
  } catch (err) {
    return {
      viewBox: '0 0 100 40',
      widthEx: 4,
      heightEx: 1.5,
      innerSvg: '',
      error: err instanceof Error ? err.message : 'Error de sintaxis LaTeX',
    };
  }
}
