import mathjaxUrl from 'mathjax-full/es5/tex-svg-full.js?url';

export type LatexSvgResult = {
  viewBox: string;
  widthEx: number;
  heightEx: number;
  innerSvg: string;
  error?: string;
};

type MathJaxGlobal = {
  tex?: Record<string, unknown>;
  svg?: Record<string, unknown>;
  startup?: {
    typeset?: boolean;
    promise?: Promise<void>;
  };
  tex2svg?: (tex: string, opts?: { display?: boolean }) => HTMLElement;
};

let loadPromise: Promise<MathJaxGlobal> | null = null;
const renderCache = new Map<string, LatexSvgResult>();

function loadMathJaxBrowser(): Promise<MathJaxGlobal> {
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<MathJaxGlobal>((resolve, reject) => {
    const win = window as unknown as { MathJax?: MathJaxGlobal };
    if (win.MathJax?.tex2svg) {
      resolve(win.MathJax);
      return;
    }

    win.MathJax = {
      tex: {
        packages: { '[+]': ['mhchem', 'ams'] },
      },
      svg: {
        fontCache: 'none',
      },
      startup: {
        typeset: false,
      },
    };

    const script = document.createElement('script');
    script.src = mathjaxUrl;
    script.async = true;
    script.onload = async () => {
      try {
        if (win.MathJax?.startup?.promise) {
          await win.MathJax.startup.promise;
        }
        if (win.MathJax?.tex2svg) {
          resolve(win.MathJax);
        } else {
          loadPromise = null;
          reject(new Error('MathJax no expuso tex2svg.'));
        }
      } catch (err) {
        loadPromise = null;
        reject(err);
      }
    };
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('No se pudo cargar el motor MathJax local.'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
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
    const mj = await loadMathJaxBrowser();
    const container = mj.tex2svg!(tex, { display: true });
    const svgEl = container.querySelector('svg');
    if (!svgEl) {
      return { viewBox: '0 0 100 40', widthEx: 4, heightEx: 1.5, innerSvg: '', error: 'No se pudo generar SVG.' };
    }
    const errNode = svgEl.querySelector('[data-mml-node="merror"]');
    if (errNode) {
      return {
        viewBox: '0 0 100 40',
        widthEx: 4,
        heightEx: 1.5,
        innerSvg: '',
        error: errNode.textContent?.trim() || 'Error de sintaxis LaTeX',
      };
    }
    const viewBox = svgEl.getAttribute('viewBox') ?? '0 0 1000 500';
    const wAttr = svgEl.getAttribute('width') ?? '6ex';
    const hAttr = svgEl.getAttribute('height') ?? '2ex';
    const widthEx = parseFloat(wAttr) || 6;
    const heightEx = parseFloat(hAttr) || 2;
    const result: LatexSvgResult = {
      viewBox,
      widthEx,
      heightEx,
      innerSvg: svgEl.innerHTML,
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
