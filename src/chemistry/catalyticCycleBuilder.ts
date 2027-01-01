import type { Atom, Bond, DocumentStyle, Note } from '../types';
import { getArcInOutGeometry } from '../appConfig';
import { id } from './oclHelpers';

export interface CatalyticCycleConfig {
  steps: number;
  radius: number;
  angle: number;
  preset?: 'suzuki' | 'heck' | null;
}

export interface CatalyticCycleBuildParams {
  cx: number;
  cy: number;
  cfg: CatalyticCycleConfig;
  activeBondLen: number;
  arrowWidth: number;
  documentStyle: DocumentStyle;
}

export function buildCatalyticCycleNotes({
  cx,
  cy,
  cfg,
  activeBondLen,
  arrowWidth,
  documentStyle,
}: CatalyticCycleBuildParams): { atoms: Atom[]; bonds: Bond[]; notes: Note[] } {
  const { steps, preset, angle: rotOffset } = cfg;
  const sc = activeBondLen / 34;
  const R = Math.round(cfg.radius * sc);
  // Keep typography consistent with publication standards (2 sizes total: labelSize & step annotation)
  const labelFont = documentStyle.labelSize;
  const titleFont = documentStyle.labelSize;
  const sideFont = documentStyle.labelSize;
  const stepFont = Math.max(9, Math.round(documentStyle.labelSize * 0.85));
  const cycStroke = Math.max(arrowWidth, Number((documentStyle.bondWidth * 1.05).toFixed(2)));
  const color = '#000000';
  const sideColor = '#000000';
  const outColor = '#000000';
  const gapDeg = preset === 'suzuki' ? 46 : preset === 'heck' ? 36 : steps <= 3 ? 34 : steps === 4 ? 28 : 22;
  const sweepDeg = Math.max(20, 360 / steps - gapDeg);
  const titleText = preset === 'suzuki'
    ? 'Suzuki–Miyaura'
    : preset === 'heck'
      ? 'Mizoroki–Heck'
      : `Cycle (${steps})`;
  const newAtoms: Atom[] = [];
  const newBonds: Bond[] = [];
  const newNotes: Note[] = [
    {
      id: id(),
      x: cx,
      y: cy,
      kind: 'text',
      text: titleText,
      fontSize: titleFont,
      bold: true,
      textAlign: 'middle',
      color,
    },
  ];
  type GenericStructKind = 'ar_x' | 'ar_r' | 'r_boh2' | 'x_boh2' | 'alkene_r' | 'trans_alkene';
  type ComplexKind = 'pd_l2' | 'ar_pd_l2_x' | 'ar_pd_l2_r_cis' | 'h_pd_l2_x' | 'heck_pi_complex' | 'heck_inserted';

  const Lbond = activeBondLen;
  const pdLen = Lbond * 1.25; // Extra breathing room around 2-letter Pd/Ar labels
  const hx = Lbond * Math.cos(Math.PI / 6); // sqrt(3)/2 * L
  const hy = Lbond * 0.5;                   // 1/2 * L

  const placeAtomsEdges = (
    pts: Array<{ element: string; x: number; y: number }>,
    edges: Array<[number, number, string]>,
    anchorX: number,
    anchorY: number,
    align: 'start' | 'middle' | 'end' = 'middle',
    radialY = 0,
  ): { atoms: Atom[]; centerX: number; centerY: number; maxX: number; maxY: number } => {
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;
    const halfH = (maxY - minY) / 2;
    const extraY = radialY * Math.max(0, halfH - 6 * sc);
    const dx = align === 'start' ? anchorX - minX : align === 'end' ? anchorX - maxX : anchorX - midX;
    const dy = anchorY + extraY - midY;
    const created: Atom[] = pts.map((p) => ({ id: id(), element: p.element, x: p.x + dx, y: p.y + dy }));
    newAtoms.push(...created);
    for (const [ia, ib, bKind] of edges) {
      newBonds.push({ id: id(), a: created[ia].id, b: created[ib].id, kind: bKind });
    }
    return { atoms: created, centerX: midX + dx, centerY: midY + dy, maxX: maxX + dx, maxY: maxY + dy };
  };

  const placeGenericStructure = (
    kind: GenericStructKind,
    anchorX: number,
    anchorY: number,
    align: 'start' | 'middle' | 'end',
    radialY = 0,
  ): { centerX: number; centerY: number; maxX: number; maxY: number } => {
    const pts: Array<{ element: string; x: number; y: number }> = [];
    const edges: Array<[number, number, string]> = [];
    if (kind === 'ar_x') {
      pts.push({ element: 'Ar', x: -Lbond / 2, y: 0 }, { element: 'X', x: Lbond / 2, y: 0 });
      edges.push([0, 1, 'single']);
    } else if (kind === 'ar_r') {
      pts.push({ element: 'Ar', x: -Lbond / 2, y: 0 }, { element: 'R', x: Lbond / 2, y: 0 });
      edges.push([0, 1, 'single']);
    } else if (kind === 'r_boh2') {
      pts.push(
        { element: 'R', x: -Lbond, y: 0 },
        { element: 'B', x: 0, y: 0 },
        { element: 'OH', x: hy, y: -hx },
        { element: 'OH', x: hy, y: hx },
      );
      edges.push([0, 1, 'single'], [1, 2, 'single'], [1, 3, 'single']);
    } else if (kind === 'x_boh2') {
      pts.push(
        { element: 'X', x: -Lbond, y: 0 },
        { element: 'B', x: 0, y: 0 },
        { element: 'OH', x: hy, y: -hx },
        { element: 'OH', x: hy, y: hx },
      );
      edges.push([0, 1, 'single'], [1, 2, 'single'], [1, 3, 'single']);
    } else if (kind === 'alkene_r') {
      pts.push(
        { element: 'C', x: -hx, y: hy / 2 },
        { element: 'C', x: 0, y: -hy / 2 },
        { element: 'R', x: hx, y: hy / 2 },
      );
      edges.push([0, 1, 'double'], [1, 2, 'single']);
    } else if (kind === 'trans_alkene') {
      pts.push(
        { element: 'Ar', x: -1.5 * hx, y: -0.5 * hy },
        { element: 'C', x: -0.5 * hx, y: 0.5 * hy },
        { element: 'C', x: 0.5 * hx, y: -0.5 * hy },
        { element: 'R', x: 1.5 * hx, y: 0.5 * hy },
      );
      edges.push([0, 1, 'single'], [1, 2, 'double'], [2, 3, 'single']);
    }
    const res = placeAtomsEdges(pts, edges, anchorX, anchorY, align, radialY);
    return { centerX: res.centerX, centerY: res.centerY, maxX: res.maxX, maxY: res.maxY };
  };

  const placeComplexStructure = (kind: ComplexKind, centerX: number, centerY: number) => {
    const pts: Array<{ element: string; x: number; y: number }> = [];
    const edges: Array<[number, number, string]> = [];
    if (kind === 'pd_l2') {
      pts.push(
        { element: 'L', x: -pdLen, y: 0 },
        { element: 'Pd', x: 0, y: 0 },
        { element: 'L', x: pdLen, y: 0 },
      );
      edges.push([0, 1, 'single'], [1, 2, 'single']);
    } else if (kind === 'ar_pd_l2_x') {
      pts.push(
        { element: 'Pd', x: 0, y: 0 },
        { element: 'Ar', x: -pdLen, y: 0 },
        { element: 'X', x: pdLen, y: 0 },
        { element: 'L', x: 0, y: -pdLen },
        { element: 'L', x: 0, y: pdLen },
      );
      edges.push([0, 1, 'single'], [0, 2, 'single'], [0, 3, 'single'], [0, 4, 'single']);
    } else if (kind === 'ar_pd_l2_r_cis') {
      pts.push(
        { element: 'Pd', x: 0, y: 0 },
        { element: 'Ar', x: -pdLen, y: 0 },
        { element: 'R', x: 0, y: -pdLen },
        { element: 'L', x: pdLen, y: 0 },
        { element: 'L', x: 0, y: pdLen },
      );
      edges.push([0, 1, 'single'], [0, 2, 'single'], [0, 3, 'single'], [0, 4, 'single']);
    } else if (kind === 'h_pd_l2_x') {
      pts.push(
        { element: 'Pd', x: 0, y: 0 },
        { element: 'H', x: -pdLen, y: 0 },
        { element: 'X', x: pdLen, y: 0 },
        { element: 'L', x: 0, y: -pdLen },
        { element: 'L', x: 0, y: pdLen },
      );
      edges.push([0, 1, 'single'], [0, 2, 'single'], [0, 3, 'single'], [0, 4, 'single']);
    } else if (kind === 'heck_pi_complex') {
      pts.push(
        { element: 'Pd', x: 0, y: 0 },
        { element: 'Ar', x: -pdLen, y: 0 },
        { element: 'X', x: pdLen, y: 0 },
        { element: 'L', x: 0, y: -pdLen },
        { element: 'C', x: -0.5 * Lbond, y: pdLen },
        { element: 'C', x: 0.5 * Lbond, y: pdLen },
        { element: 'R', x: 0.5 * Lbond + hy, y: pdLen + hx },
      );
      edges.push(
        [0, 1, 'single'],
        [0, 2, 'single'],
        [0, 3, 'single'],
        [4, 5, 'double'],
        [5, 6, 'single'],
        [0, 4, 'partial_0_5'],
        [0, 5, 'partial_0_5'],
      );
      const { atoms: created } = placeAtomsEdges(pts, edges, centerX, centerY, 'middle');
      const pd = created[0];
      const c1 = created[4];
      const c2 = created[5];
      // Electron-pushing arrows for concerted syn migratory insertion (Ar–Pd -> C1, C=C -> Pd)
      newNotes.push({
        id: id(),
        x: (pd.x - pdLen * 0.5 + c1.x) / 2 - 10 * sc,
        y: (pd.y + c1.y) / 2,
        kind: 'curved',
        length: Math.round(Lbond * 0.72),
        angle: 96,
        flip: true,
        cy: Math.round(10 * sc),
        strokeWidth: Math.max(1.3, Number((documentStyle.bondWidth * 0.85).toFixed(2))),
        color: '#dc2626',
      });
      newNotes.push({
        id: id(),
        x: (c1.x + c2.x) / 2 + 11 * sc,
        y: (pd.y + c1.y) / 2 + 2 * sc,
        kind: 'curved',
        length: Math.round(Lbond * 0.68),
        angle: -98,
        flip: true,
        cy: Math.round(9 * sc),
        strokeWidth: Math.max(1.3, Number((documentStyle.bondWidth * 0.85).toFixed(2))),
        color: '#dc2626',
      });
      return;
    } else if (kind === 'heck_inserted') {
      const hAng = (220 * Math.PI) / 180;
      const cBetaX = pdLen + hy;
      const cBetaY = -hx;
      pts.push(
        { element: 'Pd', x: 0, y: 0 },
        { element: 'L', x: -pdLen, y: 0 },
        { element: 'X', x: 0, y: pdLen },
        { element: 'C', x: pdLen, y: 0 },
        { element: 'C', x: cBetaX, y: cBetaY },
        { element: 'H', x: cBetaX + Lbond * Math.cos(hAng), y: cBetaY + Lbond * Math.sin(hAng) },
        { element: 'Ar', x: cBetaX + Lbond, y: cBetaY },
        { element: 'R', x: pdLen + hy, y: hx },
      );
      edges.push(
        [0, 1, 'single'],
        [0, 2, 'single'],
        [0, 3, 'single'],
        [3, 4, 'single'],
        [4, 5, 'single'],
        [4, 6, 'wedge'],
        [3, 7, 'hash'],
      );
    }
    placeAtomsEdges(pts, edges, centerX, centerY, 'middle');
  };

  const nodeComplexes: ComplexKind[] = preset === 'suzuki'
    ? ['pd_l2', 'ar_pd_l2_x', 'ar_pd_l2_r_cis']
    : preset === 'heck'
      ? ['pd_l2', 'ar_pd_l2_x', 'heck_pi_complex', 'heck_inserted', 'h_pd_l2_x']
      : [];
  const nodeLabels = preset
    ? []
    : Array.from({ length: steps }, (_, i) => (i === 0 ? 'Cat' : `Int ${i}`));

  type StepSpec = {
    name: string;
    arrowKind: 'converge' | 'inout' | 'diverge' | 'none';
    inStruct?: GenericStructKind;
    inLabel?: string;
    inLabelSide?: 'below' | 'right';
    outStruct?: GenericStructKind;
    outLabel?: string;
  };
  const stepSpecs: StepSpec[] = preset === 'suzuki'
    ? [
        { name: 'Oxidative\naddition', arrowKind: 'converge', inStruct: 'ar_x' },
        { name: 'Trans-\nmetallation', arrowKind: 'inout', inStruct: 'r_boh2', inLabel: '+ OH^−', inLabelSide: 'right', outLabel: 'B(OH)_3 + X^−' },
        { name: 'Reductive\nelimination', arrowKind: 'diverge', outStruct: 'ar_r' },
      ]
    : preset === 'heck'
      ? [
          { name: 'Oxidative\naddition', arrowKind: 'converge', inStruct: 'ar_x' },
          { name: 'Coordination', arrowKind: 'inout', inStruct: 'alkene_r', outLabel: 'L' },
          { name: 'syn insertion\n& rotation', arrowKind: 'none' },
          { name: 'syn β-H\nelimination', arrowKind: 'inout', inLabel: 'L', outStruct: 'trans_alkene', outLabel: '(E)' },
          { name: 'Reductive\nelimination', arrowKind: 'inout', inLabel: 'Base', outLabel: '[BaseH]^+ X^−' },
        ]
      : [];

  const alignForX = (dx: number): 'start' | 'middle' | 'end' => (dx > 18 ? 'start' : dx < -18 ? 'end' : 'middle');
  const smartAlign = (lx: number, refX: number): 'start' | 'middle' | 'end' =>
    Math.abs(lx - refX) > 22 ? alignForX(lx - refX) : alignForX(lx - cx);

  for (let i = 0; i < steps; i += 1) {
    const aNodeDeg = -90 + rotOffset + (360 / steps) * i;
    const aNode = (aNodeDeg * Math.PI) / 180;
    const cosN = Math.cos(aNode);
    const sinN = Math.sin(aNode);
    const nx = cx + cosN * R;
    const ny = cy + sinN * R;

    if (preset && nodeComplexes[i]) {
      placeComplexStructure(nodeComplexes[i], nx, ny);
    } else {
      newNotes.push({
        id: id(),
        x: nx,
        y: ny,
        kind: 'text',
        text: nodeLabels[i],
        fontSize: labelFont,
        bold: true,
        textAlign: 'middle',
      });
    }

    const aMidDeg = -90 + rotOffset + (360 / steps) * (i + 0.5);
    const aMid = (aMidDeg * Math.PI) / 180;
    const ox = Math.cos(aMid);
    const oy = Math.sin(aMid);
    const mx = cx + ox * R;
    const my = cy + oy * R;
    const tangentDeg = ((aMidDeg + 90) % 360 + 360) % 360;
    const tRad = (tangentDeg * Math.PI) / 180;
    const tx = Math.cos(tRad);
    const ty = Math.sin(tRad);

    newNotes.push({
      id: id(),
      x: mx,
      y: my,
      kind: 'arc_arrow',
      radius: R,
      sweepDeg,
      strokeWidth: cycStroke,
      angle: tangentDeg,
      color,
    });

    const spec = stepSpecs[i];
    if (spec) {
      const innerR = Math.max(48 * sc, R - (preset === 'heck' ? 84 : 68) * sc);
      const nameLines = spec.name.split('\n').length;
      newNotes.push({
        id: id(),
        x: cx + ox * innerR,
        y: cy + oy * innerR - ((nameLines - 1) * stepFont * 1.35) / 2,
        kind: 'text',
        text: spec.name,
        fontSize: stepFont,
        textAlign: 'middle',
        color: '#000000',
      });

      if (spec.arrowKind === 'converge') {
        const len = Math.round(68 * sc);
        newNotes.push({
          id: id(),
          x: mx,
          y: my,
          kind: 'arc_converge',
          length: len,
          strokeWidth: cycStroke,
          angle: tangentDeg,
          flip: false,
          color: sideColor,
        });
        const tailX = mx - len * 0.82 * tx + len * 0.56 * ox;
        const tailY = my - len * 0.82 * ty + len * 0.56 * oy;
        const lx = tailX + ox * 18 * sc - tx * 10 * sc;
        const ly = tailY + oy * 18 * sc - ty * 10 * sc;
        const align = alignForX(lx - cx);
        if (spec.inStruct) {
          const box = placeGenericStructure(spec.inStruct, lx, ly, align, oy);
          if (spec.inLabel) {
            newNotes.push({
              id: id(),
              x: box.centerX,
              y: box.maxY + Math.round(documentStyle.labelSize * 0.75 + sideFont * 1.25),
              kind: 'text',
              text: spec.inLabel,
              fontSize: sideFont,
              bold: true,
              textAlign: 'middle',
              color: sideColor,
            });
          }
        } else if (spec.inLabel) {
          newNotes.push({
            id: id(),
            x: lx,
            y: ly,
            kind: 'text',
            text: spec.inLabel,
            fontSize: sideFont,
            bold: true,
            textAlign: align,
            color: sideColor,
          });
        }
      } else if (spec.arrowKind === 'inout') {
        const len = Math.round(84 * sc);
        const g = getArcInOutGeometry(len, false);
        newNotes.push({
          id: id(),
          x: mx,
          y: my,
          kind: 'arc_inout',
          length: len,
          strokeWidth: cycStroke,
          angle: tangentDeg,
          flip: false,
          color: sideColor,
        });
        const outDist = Math.abs(g.y1);
        const span = Math.abs(g.x1);
        if (spec.inStruct || spec.inLabel) {
          const lx = mx - (span + 14 * sc) * tx + (outDist + 18 * sc) * ox;
          const ly = my - (span + 14 * sc) * ty + (outDist + 18 * sc) * oy;
          const align = smartAlign(lx, mx);
          if (spec.inStruct) {
            const box = placeGenericStructure(spec.inStruct, lx, ly, align, oy);
            if (spec.inLabel) {
              if (spec.inLabelSide === 'right') {
                newNotes.push({
                  id: id(),
                  x: box.maxX + Math.round(documentStyle.labelSize * 1.15),
                  y: box.centerY + Math.round(sideFont * 0.34),
                  kind: 'text',
                  text: spec.inLabel,
                  fontSize: sideFont,
                  bold: true,
                  textAlign: 'start',
                  color: sideColor,
                });
              } else {
                newNotes.push({
                  id: id(),
                  x: box.centerX,
                  y: box.maxY + Math.round(documentStyle.labelSize * 0.75 + sideFont * 1.25),
                  kind: 'text',
                  text: spec.inLabel,
                  fontSize: sideFont,
                  bold: true,
                  textAlign: 'middle',
                  color: sideColor,
                });
              }
            }
          } else if (spec.inLabel) {
            newNotes.push({
              id: id(),
              x: lx,
              y: ly,
              kind: 'text',
              text: spec.inLabel,
              fontSize: sideFont,
              bold: true,
              textAlign: align,
              color: sideColor,
            });
          }
        }
        if (spec.outStruct || spec.outLabel) {
          const lx = mx + (span + 14 * sc) * tx + (outDist + 18 * sc) * ox;
          const ly = my + (span + 14 * sc) * ty + (outDist + 18 * sc) * oy;
          const align = smartAlign(lx, mx);
          if (spec.outStruct) {
            const box = placeGenericStructure(spec.outStruct, lx, ly, align, oy);
            if (spec.outLabel) {
              newNotes.push({
                id: id(),
                x: box.centerX,
                y: box.maxY + Math.round(documentStyle.labelSize * 0.65 + stepFont * 1.15),
                kind: 'text',
                text: spec.outLabel,
                fontSize: stepFont,
                bold: true,
                textAlign: 'middle',
                color: outColor,
              });
            }
          } else if (spec.outLabel) {
            const isUpperExit = oy < -0.2;
            const oxLabel = isUpperExit ? mx + (span * 0.32) * tx + (outDist + 24 * sc) * ox : lx;
            const oyLabel = isUpperExit ? my + (span * 0.32) * ty + (outDist + 24 * sc) * oy : ly;
            newNotes.push({
              id: id(),
              x: oxLabel,
              y: oyLabel,
              kind: 'text',
              text: spec.outLabel,
              fontSize: sideFont,
              bold: true,
              textAlign: isUpperExit ? 'middle' : align,
              color: outColor,
            });
          }
        }
      } else if (spec.arrowKind === 'diverge') {
        const rDiv = Math.round(66 * sc);
        const sDiv = 68;
        const hDiv = ((sDiv / 2) * Math.PI) / 180;
        const x1 = -rDiv * Math.sin(hDiv);
        const y1 = -rDiv * (1 - Math.cos(hDiv));
        const rotDeg = ((tangentDeg - sDiv / 2) % 360 + 360) % 360;
        const rot = (rotDeg * Math.PI) / 180;
        const offX = x1 * Math.cos(rot) - y1 * Math.sin(rot);
        const offY = x1 * Math.sin(rot) + y1 * Math.cos(rot);
        const px = mx - offX;
        const py = my - offY;
        newNotes.push({
          id: id(),
          x: px,
          y: py,
          kind: 'arc_arrow',
          radius: rDiv,
          sweepDeg: sDiv,
          strokeWidth: cycStroke,
          angle: rotDeg,
          flip: true,
          color: '#000000',
        });
        if (spec.outStruct || spec.outLabel) {
          const tipX = px + (-x1 * Math.cos(rot) - y1 * Math.sin(rot));
          const tipY = py + (-x1 * Math.sin(rot) + y1 * Math.cos(rot));
          const lx = tipX + ox * 18 * sc + tx * 12 * sc;
          const ly = tipY + oy * 18 * sc + ty * 12 * sc;
          const align = alignForX(lx - cx);
          if (spec.outStruct) {
            const box = placeGenericStructure(spec.outStruct, lx, ly, align, oy);
            if (spec.outLabel) {
              newNotes.push({
                id: id(),
                x: box.centerX,
                y: box.maxY + Math.round(documentStyle.labelSize * 0.65 + stepFont * 1.15),
                kind: 'text',
                text: spec.outLabel,
                fontSize: stepFont,
                bold: true,
                textAlign: 'middle',
                color: outColor,
              });
            }
          } else if (spec.outLabel) {
            newNotes.push({
              id: id(),
              x: lx,
              y: ly,
              kind: 'text',
              text: spec.outLabel,
              fontSize: sideFont,
              bold: true,
              textAlign: align,
              color: outColor,
            });
          }
        }
      }
    }
  }
  return { atoms: newAtoms, bonds: newBonds, notes: newNotes };
}
