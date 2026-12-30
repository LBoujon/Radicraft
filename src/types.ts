export type Atom = {
  id: string;
  x: number;
  y: number;
  element: string;
  showLabel?: boolean;
  charge?: number;
  chargeCircled?: boolean;
  radical?: boolean;
  lonePair?: boolean;
  cip?: string;
  color?: string;
  highlight?: string;
  partialCharge?: 'δ+' | 'δ−';
  excited?: boolean;
  sphere?: boolean;
  sphereColor?: string;
  sphereRadius?: number;
};

export type Bond = {
  id: string;
  a: string;
  b: string;
  kind: string;
  color?: string;
};

export type NoteKind =
  | 'arrow'
  | 'equilibrium'
  | 'equilibrium_fwd'
  | 'resonance'
  | 'no_reaction'
  | 'dipole_arrow'
  | 'retro'
  | 'hv_arrow'
  | 'nonrad_arrow'
  | 'dashed_arrow'
  | 'plus'
  | 'bracket'
  | 'polymer'
  | 'text'
  | 'latex'
  | 'curved'
  | 'fishhook'
  | 'arc_arrow'
  | 'arc_converge'
  | 'arc_inout'
  | 'newman_circle'
  | 'aromatic_ring'
  | 'highlight_box'
  | 'shape_rect'
  | 'shape_rounded'
  | 'shape_diamond'
  | 'shape_ellipse'
  | 'shape_triangle'
  | 'shape_callout'
  | 'energy_level'
  | 'lone_pair'
  | 'lone_pair_bar'
  | 'radical'
  | 'radical_cation'
  | 'radical_anion'
  | 'ts_dagger'
  | 'charge_plus'
  | 'charge_minus'
  | 'charge_plus_circle'
  | 'charge_minus_circle'
  | 'partial_plus'
  | 'partial_minus'
  | 'excited_star'
  | 'orbital_s'
  | 'orbital_s_empty'
  | 'orbital_p'
  | 'orbital_p_shaded'
  | 'orbital_p_empty'
  | 'orbital_p_pair'
  | 'orbital_sp3'
  | 'orbital_sp3_inv'
  | 'orbital_sp3_pair'
  | 'orbital_lobe'
  | 'orbital_lobe_empty'
  | 'orbital_pi'
  | 'orbital_dz2'
  | 'orbital_dx2y2'
  | 'orbital_dxy'
  | 'orbital_fz3'
  | 'orbital_fxyz';

export type Note = {
  id: string;
  x: number;
  y: number;
  kind: NoteKind;
  text?: string;
  topText?: string;
  bottomText?: string;
  subscript?: string;
  cx?: number;
  cy?: number;
  length?: number;
  strokeWidth?: number; // arrow / line thickness in px
  radius?: number; // circular arc arrow radius in px
  sweepDeg?: number; // circular arc arrow angular span in degrees
  flip?: boolean; // mirror convergent/curved arrow across its tangent axis
  angle?: number; // degrees
  size?: number; // orbital / lone pair size in px
  showSigns?: boolean; // show +/- orbital wave-function phase signs
  width?: number;
  height?: number;
  color?: string;
  fontSize?: number;
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  textAlign?: 'start' | 'middle' | 'end';
  fillOpacity?: number;
  borderStyle?: 'solid' | 'dashed';
  cornerRadius?: number;
  labelPos?: 'top' | 'bottom' | 'inside' | 'left' | 'right';
};

export type Drawing = {
  atoms: Atom[];
  bonds: Bond[];
  notes: Note[];
};

export type DocumentStyle = {
  id: string;
  name: string;
  font: string;
  labelSize: number;
  bondWidth: number;
  bondLength?: number;
  boldWidth?: number;    // Canvas px: full width of bold bonds & wedge base (e.g. 7.5 px = 2.0 pt in ACS 1996)
  hashSpacing?: number;  // Canvas px: center-to-center spacing of hashed wedge bars (e.g. 9.375 px = 2.5 pt in ACS 1996)
  marginWidth?: number;  // Canvas px: clearance margin around atom labels (e.g. 6.0 px = 1.6 pt in ACS 1996)
  fontWeight?: number;   // 400 for publication standards (ACS/RSC/Wiley/Nature), 700 for slides/compact
  doubleGap: number;     // Percentage of bond length (e.g. 18 = 18% in ACS 1996, 20 = 20% in RSC)
  cpk: boolean;
  darkCanvas: boolean;
  canvasBg?: string;
  transparent: boolean;
  pngResolution: 1 | 300 | 600;
  showMethyl: boolean;
  circledCharges?: boolean;
  exportScale?: number; // 1 = 100% editorial (e.g. 14.4 pt ACS bond), 1.5 = slide, 2 = poster
  styleVersion?: number;
};

export type Atom3D = {
  element: string;
  x: number;
  y: number;
  z: number;
};
