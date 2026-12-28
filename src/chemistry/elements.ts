const PERIODIC_SYMBOLS = [
  'H','He','Li','Be','B','C','N','O','F','Ne','Na','Mg','Al','Si','P','S','Cl','Ar',
  'K','Ca','Sc','Ti','V','Cr','Mn','Fe','Co','Ni','Cu','Zn','Ga','Ge','As','Se','Br','Kr',
  'Rb','Sr','Y','Zr','Nb','Mo','Tc','Ru','Rh','Pd','Ag','Cd','In','Sn','Sb','Te','I','Xe',
  'Cs','Ba','La','Ce','Pr','Nd','Pm','Sm','Eu','Gd','Tb','Dy','Ho','Er','Tm','Yb','Lu',
  'Hf','Ta','W','Re','Os','Ir','Pt','Au','Hg','Tl','Pb','Bi','Po','At','Rn',
  'Fr','Ra','Ac','Th','Pa','U','Np','Pu','Am','Cm','Bk','Cf','Es','Fm','Md','No','Lr',
  'Rf','Db','Sg','Bh','Hs','Mt','Ds','Rg','Cn','Nh','Fl','Mc','Lv','Ts','Og',
] as const;

export const ATOMIC_NUMBERS: Record<string, number> = Object.fromEntries(
  PERIODIC_SYMBOLS.map((el, idx) => [el, idx + 1]),
);

export const Z_TO_ELEMENT: Record<number, string> = Object.fromEntries(
  PERIODIC_SYMBOLS.map((el, idx) => [idx + 1, el]),
);

export const STANDARD_ATOMIC_WEIGHT: Record<string, number> = {
  H: 1.008, He: 4.0026, Li: 6.94, Be: 9.0122, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Ne: 20.18,
  Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Ar: 39.948,
  K: 39.098, Ca: 40.078, Sc: 44.956, Ti: 47.867, V: 50.942, Cr: 51.996, Mn: 54.938,
  Fe: 55.845, Co: 58.933, Ni: 58.693, Cu: 63.546, Zn: 65.38, Ga: 69.723, Ge: 72.63, As: 74.922,
  Se: 78.971, Br: 79.904, Kr: 83.798, Zr: 91.224, Mo: 95.95, Ru: 101.07, Rh: 102.91, Pd: 106.42,
  Ag: 107.87, Cd: 112.41, Sn: 118.71, Sb: 121.76, Te: 127.6, I: 126.904, Xe: 131.29,
  W: 183.84, Re: 186.21, Os: 190.23, Ir: 192.22, Pt: 195.08, Au: 196.97, Hg: 200.59, Pb: 207.2, Bi: 208.98,
};

// Cordero et al. (Dalton Trans., 2008, 2832) covalent radii in Angstroms
export const COVALENT_RADII: Record<string, number> = {
  H: 0.31, Li: 1.28, Be: 0.96, B: 0.84, C: 0.76, N: 0.71, O: 0.66, F: 0.57,
  Na: 1.66, Mg: 1.41, Al: 1.21, Si: 1.11, P: 1.07, S: 1.05, Cl: 1.02, K: 2.03, Ca: 1.76,
  Ti: 1.60, Cr: 1.39, Mn: 1.39, Fe: 1.32, Co: 1.26, Ni: 1.24, Cu: 1.32, Zn: 1.22,
  Se: 1.20, Br: 1.20, Mo: 1.54, Ru: 1.46, Rh: 1.42, Pd: 1.39, Ag: 1.45, Sn: 1.39, I: 1.39,
  W: 1.62, Re: 1.51, Ir: 1.41, Pt: 1.36, Au: 1.36, Hg: 1.32, Pb: 1.46,
};

export const CPK_COLORS: Record<string, string> = {
  C: '#333b48', H: '#d8dee9', N: '#3b66d4', O: '#d94848', F: '#4fb85e',
  Cl: '#2d9b63', Br: '#9e4c32', I: '#7653a8', S: '#d4b235', P: '#d4822a',
  B: '#e08989', Si: '#c29c78', Se: '#e09030', Fe: '#c86030', Ru: '#248f8f',
  Pd: '#006985', Ir: '#175487', Pt: '#8e96a8', Au: '#d4af37', Cu: '#c88033',
};

export const IMPLICIT_H_VALENCE: Record<string, number> = {
  C: 4, N: 3, O: 2, S: 2, P: 3, B: 3, Si: 4, F: 1, Cl: 1, Br: 1, I: 1, Se: 2,
};
