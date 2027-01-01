import * as OCL from 'openchemlib';
import { getCustomMacroTemplate } from './macroTemplates.ts';
import type { Atom, Bond, Drawing } from '../types.ts';
import { ATOMIC_NUMBERS } from './elements.ts';

// Expanded abbreviation / superatom templates
// Every `smiles` is prefixed with `[Xe]` during expansion so the attachment atom
// is unambiguously the unique neighbor of Xe (e.g. C for COOH, O for OMe, N for NO2, S for Ts).
export const GROUP_DEFINITIONS: Record<string, {
  label: string;
  leftLabel?: string;
  formulaDelta: Record<string, number>;
  smiles: string;
}> = {
  'OH': { label: 'OH', leftLabel: 'HO', formulaDelta: { O: 1, H: 1 }, smiles: 'O' },
  'NH2': { label: 'NH₂', leftLabel: 'H₂N', formulaDelta: { N: 1, H: 2 }, smiles: 'N' },
  'NMe2': { label: 'NMe₂', leftLabel: 'Me₂N', formulaDelta: { N: 1, C: 2, H: 6 }, smiles: 'N(C)C' },
  'NHAc': { label: 'NHAc', leftLabel: 'AcHN', formulaDelta: { N: 1, C: 2, H: 4, O: 1 }, smiles: 'NC(=O)C' },
  'OMe': { label: 'OMe', leftLabel: 'MeO', formulaDelta: { C: 1, H: 3, O: 1 }, smiles: 'OC' },
  'OEt': { label: 'OEt', leftLabel: 'EtO', formulaDelta: { C: 2, H: 5, O: 1 }, smiles: 'OCC' },
  'OPh': { label: 'OPh', leftLabel: 'PhO', formulaDelta: { C: 6, H: 5, O: 1 }, smiles: 'Oc1ccccc1' },
  'OAc': { label: 'OAc', leftLabel: 'AcO', formulaDelta: { C: 2, H: 3, O: 2 }, smiles: 'OC(=O)C' },
  'OTf': { label: 'OTf', leftLabel: 'TfO', formulaDelta: { C: 1, F: 3, O: 3, S: 1 }, smiles: 'OS(=O)(=O)C(F)(F)F' },
  'NO2': { label: 'NO₂', leftLabel: 'O₂N', formulaDelta: { N: 1, O: 2 }, smiles: '[N+](=O)[O-]' },
  'NO': { label: 'NO', leftLabel: 'ON', formulaDelta: { N: 1, O: 1 }, smiles: 'N=O' },
  'N3': { label: 'N₃', leftLabel: 'N₃', formulaDelta: { N: 3 }, smiles: 'N=[N+]=[N-]' },
  'CHO': { label: 'CHO', leftLabel: 'OHC', formulaDelta: { C: 1, H: 1, O: 1 }, smiles: 'C=O' },
  'COOH': { label: 'COOH', leftLabel: 'HOOC', formulaDelta: { C: 1, H: 1, O: 2 }, smiles: 'C(=O)O' },
  'CO2H': { label: 'CO₂H', leftLabel: 'HO₂C', formulaDelta: { C: 1, H: 1, O: 2 }, smiles: 'C(=O)O' },
  'COOMe': { label: 'COOMe', leftLabel: 'MeOOC', formulaDelta: { C: 2, H: 3, O: 2 }, smiles: 'C(=O)OC' },
  'CO2Me': { label: 'CO₂Me', leftLabel: 'MeO₂C', formulaDelta: { C: 2, H: 3, O: 2 }, smiles: 'C(=O)OC' },
  'COOEt': { label: 'COOEt', leftLabel: 'EtOOC', formulaDelta: { C: 3, H: 5, O: 2 }, smiles: 'C(=O)OCC' },
  'CO2Et': { label: 'CO₂Et', leftLabel: 'EtO₂C', formulaDelta: { C: 3, H: 5, O: 2 }, smiles: 'C(=O)OCC' },
  'CONH2': { label: 'CONH₂', leftLabel: 'H₂NOC', formulaDelta: { C: 1, H: 2, N: 1, O: 1 }, smiles: 'C(=O)N' },
  'CF3': { label: 'CF₃', leftLabel: 'F₃C', formulaDelta: { C: 1, F: 3 }, smiles: 'C(F)(F)F' },
  'CN': { label: 'CN', leftLabel: 'NC', formulaDelta: { C: 1, N: 1 }, smiles: 'C#N' },
  'Ph': { label: 'Ph', leftLabel: 'Ph', formulaDelta: { C: 6, H: 5 }, smiles: 'c1ccccc1' },
  'Bn': { label: 'Bn', leftLabel: 'Bn', formulaDelta: { C: 7, H: 7 }, smiles: 'Cc1ccccc1' },
  'Bz': { label: 'Bz', leftLabel: 'Bz', formulaDelta: { C: 7, H: 5, O: 1 }, smiles: 'C(=O)c1ccccc1' },
  'Ac': { label: 'Ac', leftLabel: 'Ac', formulaDelta: { C: 2, H: 3, O: 1 }, smiles: 'C(=O)C' },
  'Me': { label: 'Me', leftLabel: 'Me', formulaDelta: { C: 1, H: 3 }, smiles: 'C' },
  'Et': { label: 'Et', leftLabel: 'Et', formulaDelta: { C: 2, H: 5 }, smiles: 'CC' },
  'iPr': { label: 'iPr', leftLabel: 'iPr', formulaDelta: { C: 3, H: 7 }, smiles: 'C(C)C' },
  'tBu': { label: 'tBu', leftLabel: 'tBu', formulaDelta: { C: 4, H: 9 }, smiles: 'C(C)(C)C' },
  'Boc': { label: 'Boc', leftLabel: 'Boc', formulaDelta: { C: 5, H: 9, O: 2 }, smiles: 'C(=O)OC(C)(C)C' },
  'Cbz': { label: 'Cbz', leftLabel: 'Cbz', formulaDelta: { C: 8, H: 7, O: 2 }, smiles: 'C(=O)OCc1ccccc1' },
  'Ts': { label: 'Ts', leftLabel: 'Ts', formulaDelta: { C: 7, H: 7, O: 2, S: 1 }, smiles: 'S(=O)(=O)c1ccc(C)cc1' },
  'Ms': { label: 'Ms', leftLabel: 'Ms', formulaDelta: { C: 1, H: 3, O: 2, S: 1 }, smiles: 'S(=O)(=O)C' },
  'Tf': { label: 'Tf', leftLabel: 'Tf', formulaDelta: { C: 1, F: 3, O: 2, S: 1 }, smiles: 'S(=O)(=O)C(F)(F)F' },
  'SO2Me': { label: 'SO₂Me', leftLabel: 'MeO₂S', formulaDelta: { S: 1, O: 2, C: 1, H: 3 }, smiles: 'S(=O)(=O)C' },
  'SO3H': { label: 'SO₃H', leftLabel: 'HO₃S', formulaDelta: { S: 1, O: 3, H: 1 }, smiles: 'S(=O)(=O)O' },
  'SMe': { label: 'SMe', leftLabel: 'MeS', formulaDelta: { S: 1, C: 1, H: 3 }, smiles: 'SC' },
  'TMS': { label: 'TMS', leftLabel: 'TMS', formulaDelta: { Si: 1, C: 3, H: 9 }, smiles: '[Si](C)(C)C' },
  'TBS': { label: 'TBS', leftLabel: 'TBS', formulaDelta: { Si: 1, C: 6, H: 15 }, smiles: '[Si](C)(C)C(C)(C)C' },
  'Bpin': { label: 'Bpin', leftLabel: 'Bpin', formulaDelta: { B: 1, C: 6, H: 12, O: 2 }, smiles: 'B1OC(C)(C)C(C)(C)O1' },
};

export type RingLibraryItem = {
  name: string;
  category:
    | 'Aromáticos / PAH'
    | 'Fullerenos y Nanocarbono'
    | 'Macromoléculas y Supramolecular'
    | 'Heterociclos'
    | 'Fusionados'
    | 'Azúcares y Ciclos'
    | 'Aminoácidos'
    | 'Ácidos grasos'
    | 'Inorgánicas'
    | 'Organometálica'
    | 'Disolventes · Polares próticos'
    | 'Disolventes · Polares apróticos'
    | 'Disolventes · Apolares';
  smiles: string;
  meta?: string;
};

export const RING_LIBRARY: RingLibraryItem[] = [
  // Aromáticos / PAH / Fotoquímica
  { name: 'Naftaleno', category: 'Aromáticos / PAH', smiles: 'c1ccc2ccccc2c1' },
  { name: 'Antraceno', category: 'Aromáticos / PAH', smiles: 'c1ccc2cc3ccccc3cc2c1' },
  { name: 'Fenantreno', category: 'Aromáticos / PAH', smiles: 'c1ccc2c(c1)ccc3ccccc23' },
  { name: 'Pireno', category: 'Aromáticos / PAH', smiles: 'c1cc2ccc3cccc4ccc(c1)c2c34' },
  { name: 'Bifenilo', category: 'Aromáticos / PAH', smiles: 'c1ccc(cc1)c2ccccc2' },
  { name: 'Fluoreno', category: 'Aromáticos / PAH', smiles: 'c1ccc2c(c1)Cc3ccccc23' },
  { name: 'Carbazol', category: 'Aromáticos / PAH', smiles: 'c1ccc2c(c1)[nH]c3ccccc23' },
  { name: 'E-Estilbeno', category: 'Aromáticos / PAH', smiles: 'c1ccc(/C=C/c2ccccc2)cc1' },
  { name: 'Z-Estilbeno', category: 'Aromáticos / PAH', smiles: 'c1ccc(/C=C\\c2ccccc2)cc1' },
  { name: 'BODIPY', category: 'Aromáticos / PAH', smiles: 'F[B-]1(F)n2cccc2c(c3ccc[n+]13)' },
  // Fullerenos, Nanocarbono y Jaulas 3D
  { name: 'Fullereno C₆₀', category: 'Fullerenos y Nanocarbono', smiles: 'custom:c60', meta: 'Ih · 60 C · 90 enlaces' },
  { name: 'Fullereno C₇₀', category: 'Fullerenos y Nanocarbono', smiles: 'custom:c70', meta: 'D5h · 70 C · 105 enlaces' },
  { name: 'Nanotubo SWCNT (5,5)', category: 'Fullerenos y Nanocarbono', smiles: 'custom:swcnt55', meta: 'Armchair · C₆₀H₂₀' },
  { name: 'Coranuleno (C₂₀H₁₀)', category: 'Fullerenos y Nanocarbono', smiles: 'custom:corannulene', meta: 'Buckybowl · C₅v' },
  { name: 'Coroneno (C₂₄H₁₂)', category: 'Fullerenos y Nanocarbono', smiles: 'c1cc2ccc3ccc4ccc5ccc6ccc1c7c2c3c4c5c67', meta: 'D₆h · 7 anillos' },
  { name: 'Hexabenzocoroneno (HBC)', category: 'Fullerenos y Nanocarbono', smiles: 'custom:hbc', meta: 'C₄₂H₁₈ · Nanografeno' },
  { name: 'Nano-grafeno (C₅₄H₁₈)', category: 'Fullerenos y Nanocarbono', smiles: 'custom:circumcoronene', meta: 'Circumcoroneno · 19 anillos' },
  { name: 'Cubano (C₈H₈)', category: 'Fullerenos y Nanocarbono', smiles: 'custom:cubane', meta: 'Oh · Jaula' },
  { name: 'Dodecaedrano (C₂₀H₂₀)', category: 'Fullerenos y Nanocarbono', smiles: 'custom:dodecahedrane', meta: 'Ih · Jaula' },
  { name: 'Tripticeno (C₂₀H₁₄)', category: 'Fullerenos y Nanocarbono', smiles: 'c1ccc2c(c1)C3c4ccccc4C2c5ccccc35', meta: 'D₃h · 3 hojas' },
  // Macromoléculas, Macrociclos y Supramolecular
  { name: 'Porfirina', category: 'Macromoléculas y Supramolecular', smiles: 'c1cc2cc3ccc(cc4ccc(cc5ccc(cc1[nH]2)n5)[nH]4)n3', meta: 'C₂₀H₁₄N₄' },
  { name: 'Ftalocianina', category: 'Macromoléculas y Supramolecular', smiles: 'c1ccc2c(c1)c3nc4c5ccccc5c([nH]4)nc6c7ccccc7c(n6)nc8c9ccccc9c([nH]8)nc2n3', meta: 'C₃₂H₁₈N₈' },
  { name: 'Corrol', category: 'Macromoléculas y Supramolecular', smiles: 'c1cc2cc3ccc(cc4ccc(c5ccc(c1[nH]2)[nH]5)n4)[nH]3', meta: 'Macrociclo N₄' },
  { name: '18-Corona-6', category: 'Macromoléculas y Supramolecular', smiles: 'C1COCCOCCOCCOCCOCCO1', meta: 'K⁺ host · C₁₂H₂₄O₆' },
  { name: '15-Corona-5', category: 'Macromoléculas y Supramolecular', smiles: 'C1COCCOCCOCCOCCO1', meta: 'Na⁺ host · C₁₀H₂₀O₅' },
  { name: '12-Corona-4', category: 'Macromoléculas y Supramolecular', smiles: 'C1COCCOCCOCCO1', meta: 'Li⁺ host · C₈H₁₆O₄' },
  { name: 'Cicleno (Cyclen)', category: 'Macromoléculas y Supramolecular', smiles: 'C1CNCCNCCNCCN1', meta: 'C₈H₂₀N₄ · Quelante' },
  { name: '[2.2.2]Criptando', category: 'Macromoléculas y Supramolecular', smiles: 'C1COCCOCCN2CCOCCOCCN1CCOCCOCC2', meta: 'C₁₈H₃₆N₂O₆' },
  { name: 'Calix[4]areno', category: 'Macromoléculas y Supramolecular', smiles: 'Oc1c2Cc3cccc(c3O)Cc4cccc(c4O)Cc5cccc(c5O)Cc1ccc2', meta: 'C₂₈H₂₄O₄ · Host' },
  { name: 'Pillar[5]areno', category: 'Macromoléculas y Supramolecular', smiles: 'COc1cc2Cc3cc(OC)c(cc3OC)Cc4cc(OC)c(cc4OC)Cc5cc(OC)c(cc5OC)Cc6cc(OC)c(cc6OC)Cc1cc2OC', meta: 'C₄₅H₅₀O₁₀' },
  { name: 'β-Ciclodextrina', category: 'Macromoléculas y Supramolecular', smiles: 'OC[C@H]1O[C@H]2O[C@H]3[C@@H](O)[C@H](O)[C@@H](O[C@H]4[C@@H](O)[C@H](O)[C@@H](O[C@H]5[C@@H](O)[C@H](O)[C@@H](O[C@H]6[C@@H](O)[C@H](O)[C@@H](O[C@H]7[C@@H](O)[C@H](O)[C@@H](O[C@H]8[C@@H](O)[C@H](O)[C@@H](O[C@H]1[C@@H](O)[C@H]2O)O[C@@H]8CO)O[C@@H]7CO)O[C@@H]6CO)O[C@@H]5CO)O[C@@H]4CO)O[C@@H]3CO', meta: '7 glucosas · C₄₂H₇₀O₃₅' },
  { name: '[2.2]Paraciclofano', category: 'Macromoléculas y Supramolecular', smiles: 'C1Cc2ccc(CCc3ccc1cc3)cc2', meta: 'C₁₆H₁₆' },
  { name: 'Diimida de perileno (PDI)', category: 'Macromoléculas y Supramolecular', smiles: 'O=C1NC(=O)c2ccc3c4ccc5c6c(ccc(c7ccc1c2c73)c64)C(=O)NC5=O', meta: 'C₂₄H₁₀N₂O₄ · Fotofísica' },
  { name: 'Dendrímero PAMAM (G0)', category: 'Macromoléculas y Supramolecular', smiles: 'N(CCC(=O)NCCN)(CCC(=O)NCCN)CCN(CCC(=O)NCCN)CCC(=O)NCCN', meta: 'C₂₂H₄₈N₁₀O₄' },
  // Heterociclos 5/6
  { name: 'Piridina', category: 'Heterociclos', smiles: 'c1ccncc1' },
  { name: 'Pirimidina', category: 'Heterociclos', smiles: 'c1cncnc1' },
  { name: 'Pirazina', category: 'Heterociclos', smiles: 'c1cnccn1' },
  { name: 'Pirrol', category: 'Heterociclos', smiles: 'c1cc[nH]c1' },
  { name: 'Furano', category: 'Heterociclos', smiles: 'c1ccoc1' },
  { name: 'Tiofeno', category: 'Heterociclos', smiles: 'c1ccsc1' },
  { name: 'Imidazol', category: 'Heterociclos', smiles: 'c1c[nH]cn1' },
  { name: 'Oxazol', category: 'Heterociclos', smiles: 'c1cocn1' },
  { name: 'Tiazol', category: 'Heterociclos', smiles: 'c1cscn1' },
  { name: '1,2,3-Triazol', category: 'Heterociclos', smiles: 'c1cn[nH]n1' },
  { name: '4H-Pirano', category: 'Heterociclos', smiles: 'C1C=COC=C1' },
  { name: '2H-Pirano', category: 'Heterociclos', smiles: 'C1=CC=COC1' },
  { name: 'THF', category: 'Heterociclos', smiles: 'C1CCOC1' },
  { name: 'Piperidina', category: 'Heterociclos', smiles: 'C1CCNCC1' },
  { name: 'Morfolina', category: 'Heterociclos', smiles: 'C1COCCN1' },
  // Fusionados / Fotoquímica
  { name: 'Indol', category: 'Fusionados', smiles: 'c1ccc2[nH]ccc2c1' },
  { name: 'Benzofurano', category: 'Fusionados', smiles: 'c1ccc2occc2c1' },
  { name: 'Benzotiofeno', category: 'Fusionados', smiles: 'c1ccc2sccc2c1' },
  { name: 'Benzimidazol', category: 'Fusionados', smiles: 'c1ccc2[nH]cnc2c1' },
  { name: 'Quinolina', category: 'Fusionados', smiles: 'c1ccc2ncccc2c1' },
  { name: 'Isoquinolina', category: 'Fusionados', smiles: 'c1ccc2cnccc2c1' },
  { name: 'Purina', category: 'Fusionados', smiles: 'c1ncc2[nH]cnc2n1' },
  { name: 'Cumarina', category: 'Fusionados', smiles: 'O=c1ccc2ccccc2o1' },
  { name: 'Cromona', category: 'Fusionados', smiles: 'O=c1ccoc2ccccc12' },
  { name: 'Flavona', category: 'Fusionados', smiles: 'O=c1cc(oc2ccccc12)c3ccccc3' },
  { name: 'Xantona', category: 'Fusionados', smiles: 'O=c1c2ccccc2oc3ccccc13' },
  { name: 'Acridina', category: 'Fusionados', smiles: 'c1ccc2nc3ccccc3cc2c1' },
  // Azúcares y Ciclos saturados
  { name: 'Cicloheptano', category: 'Azúcares y Ciclos', smiles: 'C1CCCCCC1' },
  { name: 'Ciclooctano', category: 'Azúcares y Ciclos', smiles: 'C1CCCCCCC1' },
  { name: 'Decalina', category: 'Azúcares y Ciclos', smiles: 'C1CCC2CCCCC2C1' },
  { name: 'Norbornano', category: 'Azúcares y Ciclos', smiles: 'C1CC2CCC1C2' },
  { name: 'Adamantano', category: 'Azúcares y Ciclos', smiles: 'C1C2CC3CC1CC(C2)C3' },
  { name: 'D-Glucopiranosa', category: 'Azúcares y Ciclos', smiles: 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H](O)[C@@H]1O' },
  { name: 'D-Ribofuranosa', category: 'Azúcares y Ciclos', smiles: 'OC[C@H]1O[C@@H](O)[C@H](O)[C@@H]1O' },
  { name: 'Núcleo Esteroide', category: 'Azúcares y Ciclos', smiles: 'C1CCC2C(C1)CCC3C2CCC4CCCC34' },
  // Aminoácidos (20 proteinogénicos, serie L con estereoquímica exacta)
  { name: 'Glicina (Gly · G)', category: 'Aminoácidos', smiles: 'NCC(=O)O', meta: 'Apolar · aquiral' },
  { name: 'L-Alanina (Ala · A)', category: 'Aminoácidos', smiles: 'C[C@H](N)C(=O)O', meta: 'Apolar · (S)' },
  { name: 'L-Valina (Val · V)', category: 'Aminoácidos', smiles: 'CC(C)[C@H](N)C(=O)O', meta: 'Apolar · (S)' },
  { name: 'L-Leucina (Leu · L)', category: 'Aminoácidos', smiles: 'CC(C)C[C@H](N)C(=O)O', meta: 'Apolar · (S)' },
  { name: 'L-Isoleucina (Ile · I)', category: 'Aminoácidos', smiles: 'CC[C@H](C)[C@H](N)C(=O)O', meta: 'Apolar · (2S,3S)' },
  { name: 'L-Prolina (Pro · P)', category: 'Aminoácidos', smiles: 'O=C(O)[C@@H]1CCCN1', meta: 'Cíclico · (S)' },
  { name: 'L-Fenilalanina (Phe · F)', category: 'Aminoácidos', smiles: 'N[C@@H](Cc1ccccc1)C(=O)O', meta: 'Aromático · (S)' },
  { name: 'L-Tirosina (Tyr · Y)', category: 'Aminoácidos', smiles: 'N[C@@H](Cc1ccc(O)cc1)C(=O)O', meta: 'Aromático · (S)' },
  { name: 'L-Triptófano (Trp · W)', category: 'Aminoácidos', smiles: 'N[C@@H](Cc1c[nH]c2ccccc12)C(=O)O', meta: 'Aromático · (S)' },
  { name: 'L-Serina (Ser · S)', category: 'Aminoácidos', smiles: 'N[C@@H](CO)C(=O)O', meta: 'Polar · (S)' },
  { name: 'L-Treonina (Thr · T)', category: 'Aminoácidos', smiles: 'C[C@@H](O)[C@H](N)C(=O)O', meta: 'Polar · (2S,3R)' },
  { name: 'L-Cisteína (Cys · C)', category: 'Aminoácidos', smiles: 'N[C@@H](CS)C(=O)O', meta: 'Tiol · (R)' },
  { name: 'L-Metionina (Met · M)', category: 'Aminoácidos', smiles: 'CSCC[C@H](N)C(=O)O', meta: 'Tioéter · (S)' },
  { name: 'L-Asparagina (Asn · N)', category: 'Aminoácidos', smiles: 'NC(=O)C[C@H](N)C(=O)O', meta: 'Amida · (S)' },
  { name: 'L-Glutamina (Gln · Q)', category: 'Aminoácidos', smiles: 'NC(=O)CC[C@H](N)C(=O)O', meta: 'Amida · (S)' },
  { name: 'Ác. L-Aspártico (Asp · D)', category: 'Aminoácidos', smiles: 'N[C@@H](CC(=O)O)C(=O)O', meta: 'Ácido · (S)' },
  { name: 'Ác. L-Glutámico (Glu · E)', category: 'Aminoácidos', smiles: 'N[C@@H](CCC(=O)O)C(=O)O', meta: 'Ácido · (S)' },
  { name: 'L-Lisina (Lys · K)', category: 'Aminoácidos', smiles: 'NCCCC[C@H](N)C(=O)O', meta: 'Básico · (S)' },
  { name: 'L-Arginina (Arg · R)', category: 'Aminoácidos', smiles: 'NC(=N)NCCC[C@H](N)C(=O)O', meta: 'Básico · (S)' },
  { name: 'L-Histidina (His · H)', category: 'Aminoácidos', smiles: 'N[C@@H](Cc1c[nH]cn1)C(=O)O', meta: 'Básico · (S)' },
  // Ácidos grasos
  { name: 'Ác. Láurico (C12:0)', category: 'Ácidos grasos', smiles: 'CCCCCCCCCCCC(=O)O' },
  { name: 'Ác. Mirístico (C14:0)', category: 'Ácidos grasos', smiles: 'CCCCCCCCCCCCCC(=O)O' },
  { name: 'Ác. Palmítico (C16:0)', category: 'Ácidos grasos', smiles: 'CCCCCCCCCCCCCCCC(=O)O' },
  { name: 'Ác. Esteárico (C18:0)', category: 'Ácidos grasos', smiles: 'CCCCCCCCCCCCCCCCCC(=O)O' },
  { name: 'Ác. Oleico (C18:1 cis)', category: 'Ácidos grasos', smiles: 'CCCCCCCC/C=C\\CCCCCCCC(=O)O' },
  { name: 'Ác. Linoleico (C18:2)', category: 'Ácidos grasos', smiles: 'CCCCC/C=C\\C/C=C\\CCCCCCCC(=O)O' },
  { name: 'Ác. α-Linolénico (C18:3)', category: 'Ácidos grasos', smiles: 'CC/C=C\\C/C=C\\C/C=C\\CCCCCCCC(=O)O' },
  { name: 'Ác. Araquidónico (C20:4)', category: 'Ácidos grasos', smiles: 'CCCCC/C=C\\C/C=C\\C/C=C\\C/C=C\\CCCC(=O)O' },
  // Inorgánicas y reactivos comunes
  { name: 'H₂O (Agua)', category: 'Inorgánicas', smiles: 'O' },
  { name: 'H₃O⁺ (Hidronio)', category: 'Inorgánicas', smiles: '[OH3+]' },
  { name: 'OH⁻ (Hidróxido)', category: 'Inorgánicas', smiles: '[OH-]' },
  { name: 'CO₂', category: 'Inorgánicas', smiles: 'O=C=O' },
  { name: 'CO', category: 'Inorgánicas', smiles: '[C-]#[O+]' },
  { name: 'NH₃', category: 'Inorgánicas', smiles: 'N' },
  { name: 'HCl', category: 'Inorgánicas', smiles: 'Cl' },
  { name: 'HBr', category: 'Inorgánicas', smiles: 'Br' },
  { name: 'NaCl', category: 'Inorgánicas', smiles: '[Na+].[Cl-]' },
  { name: 'NaOH', category: 'Inorgánicas', smiles: '[Na+].[OH-]' },
  { name: 'K₂CO₃', category: 'Inorgánicas', smiles: '[K+].[K+].[O-]C(=O)[O-]' },
  { name: 'NaBH₄', category: 'Inorgánicas', smiles: '[Na+].[BH4-]' },
  { name: 'H₂SO₄', category: 'Inorgánicas', smiles: 'OS(=O)(=O)O' },
  { name: 'HNO₃', category: 'Inorgánicas', smiles: 'O[N+](=O)[O-]' },
  { name: 'H₃PO₄', category: 'Inorgánicas', smiles: 'OP(=O)(O)O' },
  { name: 'SOCl₂', category: 'Inorgánicas', smiles: 'O=S(Cl)Cl' },
  { name: 'H₂O₂', category: 'Inorgánicas', smiles: 'OO' },
  { name: 'O₃ (Ozono)', category: 'Inorgánicas', smiles: '[O-][O+]=O' },
  // Organometálica y ligandos
  { name: 'Ferroceno (Cp₂Fe)', category: 'Organometálica', smiles: 'custom:ferrocene', meta: 'C₁₀H₁₀Fe · Sándwich' },
  { name: 'dppf', category: 'Organometálica', smiles: 'custom:dppf', meta: '1,1′-Bis(difenilfosfino)ferroceno' },
  { name: 'PPh₃', category: 'Organometálica', smiles: 'c1ccc(cc1)P(c2ccccc2)c3ccccc3' },
  { name: 'Pd(PPh₃)₄', category: 'Organometálica', smiles: 'c1ccc(P(c2ccccc2)(c2ccccc2)[Pd](P(c2ccccc2)(c2ccccc2)c2ccccc2)(P(c2ccccc2)(c2ccccc2)c2ccccc2)P(c2ccccc2)(c2ccccc2)c2ccccc2)cc1', meta: 'Tetrakis Pd(0)' },
  { name: 'PhMgBr (Grignard)', category: 'Organometálica', smiles: 'c1ccc(cc1)[Mg]Br' },
  { name: 'MeMgBr', category: 'Organometálica', smiles: 'C[Mg]Br' },
  { name: 'n-BuLi', category: 'Organometálica', smiles: 'CCCC[Li]' },
  { name: 'PhB(OH)₂ (Suzuki)', category: 'Organometálica', smiles: 'OB(O)c1ccccc1' },
  { name: 'Pd(OAc)₂', category: 'Organometálica', smiles: 'CC(=O)O[Pd]OC(=O)C' },
  { name: 'PdCl₂', category: 'Organometálica', smiles: 'Cl[Pd]Cl' },
  { name: 'Cisplatino', category: 'Organometálica', smiles: 'N[Pt](N)(Cl)Cl' },
  { name: '2,2′-Bipiridina (bpy)', category: 'Organometálica', smiles: 'c1ccnc(c1)c2ccccn2' },
  { name: '2,2′:6′,2″-Terpiridina (tpy)', category: 'Organometálica', smiles: 'c1ccnc(-c2cccc(-c3ccccn3)n2)c1', meta: 'Tridentado N₃' },
  { name: '1,10-Fenantrolina', category: 'Organometálica', smiles: 'c1cnc2c(c1)ccc3cccnc23' },
  { name: 'Salen', category: 'Organometálica', smiles: 'Oc1ccccc1/C=N/CC/N=C/c2ccccc2O' },
  { name: 'dppe', category: 'Organometálica', smiles: 'c1ccc(cc1)P(CCP(c2ccccc2)c3ccccc3)c4ccccc4' },
  { name: 'BINAP', category: 'Organometálica', smiles: 'c1ccc(cc1)P(c2ccccc2)c3ccc4ccccc4c3-c5c(ccc6ccccc56)P(c7ccccc7)c8ccccc8' },
  { name: 'Xantphos', category: 'Organometálica', smiles: 'CC1(C)c2cccc(P(c3ccccc3)c3ccccc3)c2Oc2c(P(c3ccccc3)c3ccccc3)cccc21', meta: 'Difosfina (108°)' },
  { name: 'XPhos', category: 'Organometálica', smiles: 'CC(C)c1cc(C(C)C)c(-c2ccccc2P(C2CCCCC2)C2CCCCC2)c(C(C)C)c1', meta: 'Buchwald' },
  { name: 'SPhos', category: 'Organometálica', smiles: 'COc1cccc(OC)c1-c1ccccc1P(C1CCCCC1)C1CCCCC1', meta: 'Buchwald' },
  { name: 'IPr (NHC)', category: 'Organometálica', smiles: 'CC(C)c1cccc(C(C)C)c1N1C=CN(c2c(C(C)C)cccc2C(C)C)[C]1', meta: 'Carbeno NHC' },
  { name: 'IMes (NHC)', category: 'Organometálica', smiles: 'Cc1cc(C)c(N2C=CN(c3c(C)cc(C)cc3C)[C]2)c(C)c1', meta: 'Carbeno NHC' },
  { name: 'acac (Acetilacetona)', category: 'Organometálica', smiles: 'CC(=O)CC(=O)C', meta: 'Ligando O,O' },
  { name: 'EDTA', category: 'Organometálica', smiles: 'OC(=O)CN(CC(=O)O)CCN(CC(=O)O)CC(=O)O', meta: 'Hexadentado' },
  { name: 'TEMPO (radical)', category: 'Organometálica', smiles: 'CC1(C)CCCC(C)(C)N1[O]', meta: 'Radical libre estable' },
  { name: 'DMAP', category: 'Organometálica', smiles: 'CN(C)c1ccncc1', meta: 'Organocatalizador' },
  { name: 'DBU', category: 'Organometálica', smiles: 'C1CCC2=NCCCN2CC1', meta: 'Base no nucleófila' },
  { name: 'DABCO', category: 'Organometálica', smiles: 'C1CN2CCN1CC2', meta: 'Base / Catalizador' },

  // Disolventes · Polares próticos
  { name: 'Agua (H₂O)', category: 'Disolventes · Polares próticos', smiles: 'O', meta: 'b.p. 100 °C · ε 80.1' },
  { name: 'Metanol (MeOH)', category: 'Disolventes · Polares próticos', smiles: 'CO', meta: 'b.p. 65 °C · ε 32.7' },
  { name: 'Etanol (EtOH)', category: 'Disolventes · Polares próticos', smiles: 'CCO', meta: 'b.p. 78 °C · ε 24.5' },
  { name: 'Isopropanol (i-PrOH)', category: 'Disolventes · Polares próticos', smiles: 'CC(C)O', meta: 'b.p. 82 °C · ε 19.9' },
  { name: 'tert-Butanol (t-BuOH)', category: 'Disolventes · Polares próticos', smiles: 'CC(C)(C)O', meta: 'b.p. 82 °C · ε 12.5' },
  { name: 'Ác. acético (AcOH)', category: 'Disolventes · Polares próticos', smiles: 'CC(=O)O', meta: 'b.p. 118 °C · ε 6.2' },
  { name: 'Ác. fórmico (HCOOH)', category: 'Disolventes · Polares próticos', smiles: 'O=CO', meta: 'b.p. 101 °C · ε 58.5' },
  { name: 'Etilenglicol', category: 'Disolventes · Polares próticos', smiles: 'OCCO', meta: 'b.p. 197 °C · ε 37.7' },
  { name: 'Glicerol', category: 'Disolventes · Polares próticos', smiles: 'OCC(O)CO', meta: 'b.p. 290 °C · ε 42.5' },
  { name: 'TFE (CF₃CH₂OH)', category: 'Disolventes · Polares próticos', smiles: 'OCC(F)(F)F', meta: 'b.p. 74 °C · ε 27.7' },
  { name: 'HFIP', category: 'Disolventes · Polares próticos', smiles: 'OC(C(F)(F)F)C(F)(F)F', meta: 'b.p. 59 °C · ε 16.7' },

  // Disolventes · Polares apróticos
  { name: 'DMSO', category: 'Disolventes · Polares apróticos', smiles: 'CS(=O)C', meta: 'b.p. 189 °C · ε 46.7' },
  { name: 'DMF', category: 'Disolventes · Polares apróticos', smiles: 'CN(C)C=O', meta: 'b.p. 153 °C · ε 36.7' },
  { name: 'DMAc', category: 'Disolventes · Polares apróticos', smiles: 'CC(=O)N(C)C', meta: 'b.p. 165 °C · ε 37.8' },
  { name: 'Acetonitrilo (MeCN)', category: 'Disolventes · Polares apróticos', smiles: 'CC#N', meta: 'b.p. 82 °C · ε 37.5' },
  { name: 'Acetona', category: 'Disolventes · Polares apróticos', smiles: 'CC(=O)C', meta: 'b.p. 56 °C · ε 20.7' },
  { name: 'THF', category: 'Disolventes · Polares apróticos', smiles: 'C1CCOC1', meta: 'b.p. 66 °C · ε 7.6' },
  { name: '2-MeTHF', category: 'Disolventes · Polares apróticos', smiles: 'CC1CCCO1', meta: 'b.p. 80 °C · ε 7.0' },
  { name: 'EtOAc', category: 'Disolventes · Polares apróticos', smiles: 'CCOC(=O)C', meta: 'b.p. 77 °C · ε 6.0' },
  { name: 'DCM (CH₂Cl₂)', category: 'Disolventes · Polares apróticos', smiles: 'ClCCl', meta: 'b.p. 40 °C · ε 8.9' },
  { name: 'CHCl₃', category: 'Disolventes · Polares apróticos', smiles: 'ClC(Cl)Cl', meta: 'b.p. 61 °C · ε 4.8' },
  { name: 'Piridina', category: 'Disolventes · Polares apróticos', smiles: 'c1ccncc1', meta: 'b.p. 115 °C · ε 12.4' },
  { name: '1,4-Dioxano', category: 'Disolventes · Polares apróticos', smiles: 'C1COCCO1', meta: 'b.p. 101 °C · ε 2.2' },
  { name: 'NMP', category: 'Disolventes · Polares apróticos', smiles: 'CN1CCCC1=O', meta: 'b.p. 202 °C · ε 32.2' },
  { name: 'Sulfolano', category: 'Disolventes · Polares apróticos', smiles: 'O=S1(=O)CCCC1', meta: 'b.p. 285 °C · ε 43.3' },
  { name: 'Nitrometano (MeNO₂)', category: 'Disolventes · Polares apróticos', smiles: 'C[N+](=O)[O-]', meta: 'b.p. 101 °C · ε 35.9' },
  { name: 'Et₂O', category: 'Disolventes · Polares apróticos', smiles: 'CCOCC', meta: 'b.p. 35 °C · ε 4.3' },
  { name: 'MTBE', category: 'Disolventes · Polares apróticos', smiles: 'COC(C)(C)C', meta: 'b.p. 55 °C · ε 2.6' },
  { name: 'DME', category: 'Disolventes · Polares apróticos', smiles: 'COCCOC', meta: 'b.p. 85 °C · ε 7.2' },

  // Disolventes · Apolares
  { name: 'Pentano', category: 'Disolventes · Apolares', smiles: 'CCCCC', meta: 'b.p. 36 °C · ε 1.8' },
  { name: 'Hexano', category: 'Disolventes · Apolares', smiles: 'CCCCCC', meta: 'b.p. 69 °C · ε 1.9' },
  { name: 'Heptano', category: 'Disolventes · Apolares', smiles: 'CCCCCCC', meta: 'b.p. 98 °C · ε 1.9' },
  { name: 'Ciclohexano', category: 'Disolventes · Apolares', smiles: 'C1CCCCC1', meta: 'b.p. 81 °C · ε 2.0' },
  { name: 'Benceno', category: 'Disolventes · Apolares', smiles: 'c1ccccc1', meta: 'b.p. 80 °C · ε 2.3' },
  { name: 'Tolueno', category: 'Disolventes · Apolares', smiles: 'Cc1ccccc1', meta: 'b.p. 111 °C · ε 2.4' },
  { name: 'p-Xileno', category: 'Disolventes · Apolares', smiles: 'Cc1ccc(C)cc1', meta: 'b.p. 138 °C · ε 2.3' },
  { name: 'CCl₄', category: 'Disolventes · Apolares', smiles: 'ClC(Cl)(Cl)Cl', meta: 'b.p. 77 °C · ε 2.2' },
  { name: 'CS₂', category: 'Disolventes · Apolares', smiles: 'S=C=S', meta: 'b.p. 46 °C · ε 2.6' },
];

type OclMolLike = {
  inventCoordinates(opts?: object): void;
  getAllAtoms(): number;
  getAtomX(i: number): number;
  getAtomY(i: number): number;
  getAtomLabel(i: number): string;
  getAtomCharge(i: number): number;
  getAllBonds(): number;
  getBondAtom(idx: number, bond: number): number;
  getBondOrder(bond: number): number;
};

const smilesTemplateCache = new Map<string, {
  atoms: Array<{ dx: number; dy: number; element: string; charge?: number }>;
  bonds: Array<[number, number, string]>;
}>();

/**
 * Generates oriented, bond-length-normalized 2D atoms & bonds for any SMILES
 * ring/scaffold template, centered at `center` and rotated by `angleDeg`.
 */
export function buildTemplateFromSmiles(
  smiles: string,
  center: { x: number; y: number },
  bondLength = 54,
  angleDeg = 0,
): { atoms: Atom[]; bonds: Bond[] } | null {
  try {
    let cached = smilesTemplateCache.get(smiles);
    if (!cached && smiles.startsWith('custom:')) {
      const custom = getCustomMacroTemplate(smiles);
      if (!custom) return null;
      cached = custom;
      smilesTemplateCache.set(smiles, cached);
    }
    if (!cached) {
      const mol = OCL.Molecule.fromSmiles(smiles) as unknown as OclMolLike & { ensureHelperArrays?: (n: number) => void; getBondType?: (b: number) => number };
      mol.inventCoordinates({ keepHydrogens: false, seed: 1 });
      mol.ensureHelperArrays?.(7);
      const count = mol.getAllAtoms();
      const bCount = mol.getAllBonds();
      if (count < 1) return null;

      // Keep OCL's screen-coordinate Y orientation (+Y down) so chiral wedges/hashes stay stereochemically exact
      const rawPts = Array.from({ length: count }, (_, i) => ({
        x: mol.getAtomX(i),
        y: mol.getAtomY(i),
      }));
      const rawBonds: Array<[number, number, number, number]> = [];
      const lens: number[] = [];
      for (let i = 0; i < bCount; i += 1) {
        const a = mol.getBondAtom(0, i);
        const b = mol.getBondAtom(1, i);
        const order = mol.getBondOrder(i);
        const bType = mol.getBondType ? mol.getBondType(i) : 0;
        rawBonds.push([a, b, order, bType]);
        const d = Math.hypot(rawPts[b].x - rawPts[a].x, rawPts[b].y - rawPts[a].y);
        if (d > 1e-4) lens.push(d);
      }
      const meanLen = lens.length ? lens.reduce((s, l) => s + l, 0) / lens.length : 1;
      const cx = rawPts.reduce((s, p) => s + p.x, 0) / count;
      const cy = rawPts.reduce((s, p) => s + p.y, 0) / count;
      const kinds: Record<number, string> = { 1: 'single', 2: 'double', 3: 'triple', 4: 'aromatic' };
      const cUp = Reflect.get(OCL.Molecule, 'cBondTypeUp');
      const cDown = Reflect.get(OCL.Molecule, 'cBondTypeDown');
      const cCross = Reflect.get(OCL.Molecule, 'cBondTypeCross');
      const used = new Set<number>();
      const normBonds: Array<[number, number, string]> = rawBonds.map(([a, b, order, bType]) => {
        if (bType === cUp) return [a, b, 'wedge'];
        if (bType === cDown) return [a, b, 'hash'];
        if (bType === cCross) return [a, b, 'wavy'];
        let kind = kinds[order] ?? 'single';
        if (kind === 'aromatic') {
          if (!used.has(a) && !used.has(b)) { kind = 'double'; used.add(a); used.add(b); }
          else kind = 'single';
        }
        return [a, b, kind];
      });
      cached = {
        atoms: rawPts.map((pt, i) => {
          const charge = mol.getAtomCharge(i);
          return {
            dx: (pt.x - cx) / meanLen,
            dy: (pt.y - cy) / meanLen,
            element: mol.getAtomLabel(i) || 'C',
            ...(charge ? { charge } : {}),
          };
        }),
        bonds: normBonds,
      };
      smilesTemplateCache.set(smiles, cached);
    }

    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const atoms: Atom[] = cached.atoms.map((a, i) => {
      const sx = a.dx * bondLength;
      const sy = a.dy * bondLength;
      return {
        id: `tpl_${i}_${Math.random().toString(36).slice(2, 6)}`,
        x: center.x + sx * cos - sy * sin,
        y: center.y + sx * sin + sy * cos,
        element: a.element,
        ...(a.charge ? { charge: a.charge } : {}),
      };
    });
    const bonds: Bond[] = cached.bonds.map(([a, b, kind], i) => ({
      id: `tplb_${i}_${Math.random().toString(36).slice(2, 6)}`,
      a: atoms[a].id,
      b: atoms[b].id,
      kind,
    }));
    return { atoms, bonds };
  } catch {
    return null;
  }
}

export function normalizeGroupKey(raw: string): string {
  const subToAscii: Record<string, string> = {
    '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
    '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  };
  return raw.replace(/^[–—-]\s*/, '').replace(/[₀-₉]/g, (c) => subToAscii[c] ?? c).trim();
}

/**
 * Builds an oriented 2D substructure for a functional group using `[Xe]` as an
 * unambiguous attachment-point marker so the bond always connects to the exact
 * right atom (C for COOH, O for OMe, N for NO2, S for Ts, B for Bpin, etc.)
 * and rotates the expanded group cleanly away from the parent atom.
 */
export function buildExpandedGroupSubstructure(
  groupKey: string,
  anchor: { x: number; y: number },
  parentPos: { x: number; y: number } | null,
  bondLength = 54,
  idPrefix = 'exp',
): { atoms: Atom[]; bonds: Bond[]; rootId: string } | null {
  const grp = GROUP_DEFINITIONS[groupKey];
  if (!grp) return null;
  try {
    const mol = OCL.Molecule.fromSmiles(`[Xe]${grp.smiles}`) as unknown as OclMolLike;
    mol.inventCoordinates({ keepHydrogens: false, seed: 1 });
    const count = mol.getAllAtoms();
    const bCount = mol.getAllBonds();
    if (count < 2) return null;

    // Locate the Xe dummy atom and its unique neighbor (the true attachment atom)
    let xeIdx = -1;
    for (let i = 0; i < count; i += 1) {
      if (mol.getAtomLabel(i) === 'Xe') { xeIdx = i; break; }
    }
    if (xeIdx === -1) return null;

    let attachIdx = -1;
    for (let i = 0; i < bCount; i += 1) {
      const a = mol.getBondAtom(0, i);
      const b = mol.getBondAtom(1, i);
      if (a === xeIdx) { attachIdx = b; break; }
      if (b === xeIdx) { attachIdx = a; break; }
    }
    if (attachIdx === -1) return null;

    // Raw OCL coordinates (invert Y for SVG canvas)
    const rawPts = Array.from({ length: count }, (_, i) => ({
      x: mol.getAtomX(i),
      y: -mol.getAtomY(i),
    }));

    // Scale to match canvas bondLength
    const xeToAttach = Math.hypot(
      rawPts[attachIdx].x - rawPts[xeIdx].x,
      rawPts[attachIdx].y - rawPts[xeIdx].y,
    ) || 1;
    const scale = bondLength / xeToAttach;

    // Compute rotation so (xe -> attach) aligns with (parentPos -> anchor)
    const srcAngle = Math.atan2(
      rawPts[attachIdx].y - rawPts[xeIdx].y,
      rawPts[attachIdx].x - rawPts[xeIdx].x,
    );
    const dstAngle = parentPos
      ? Math.atan2(anchor.y - parentPos.y, anchor.x - parentPos.x)
      : 0;
    const rot = dstAngle - srcAngle;
    const cos = Math.cos(rot), sin = Math.sin(rot);

    const idxToId = new Map<number, string>();
    const atoms: Atom[] = [];
    for (let i = 0; i < count; i += 1) {
      if (i === xeIdx) continue;
      const nid = `${idPrefix}_${i}_${Math.random().toString(36).slice(2, 6)}`;
      idxToId.set(i, nid);
      const dx = (rawPts[i].x - rawPts[attachIdx].x) * scale;
      const dy = (rawPts[i].y - rawPts[attachIdx].y) * scale;
      const charge = mol.getAtomCharge(i);
      atoms.push({
        id: nid,
        x: anchor.x + dx * cos - dy * sin,
        y: anchor.y + dx * sin + dy * cos,
        element: mol.getAtomLabel(i) || 'C',
        ...(charge ? { charge } : {}),
      });
    }

    const kinds: Record<number, string> = { 1: 'single', 2: 'double', 3: 'triple', 4: 'aromatic' };
    const bonds: Bond[] = [];
    for (let i = 0; i < bCount; i += 1) {
      const a = mol.getBondAtom(0, i);
      const b = mol.getBondAtom(1, i);
      if (a === xeIdx || b === xeIdx) continue;
      const idA = idxToId.get(a);
      const idB = idxToId.get(b);
      if (!idA || !idB) continue;
      bonds.push({
        id: `${idPrefix}b_${i}_${Math.random().toString(36).slice(2, 6)}`,
        a: idA,
        b: idB,
        kind: kinds[mol.getBondOrder(i)] ?? 'single',
      });
    }

    // Kekulize any aromatic bonds in the expanded substructure (e.g. Ph, Ts, Bz)
    const used = new Set<string>();
    bonds.forEach((bond) => {
      if (bond.kind !== 'aromatic') return;
      if (!used.has(bond.a) && !used.has(bond.b)) {
        bond.kind = 'double';
        used.add(bond.a);
        used.add(bond.b);
      } else {
        bond.kind = 'single';
      }
    });

    const rootId = idxToId.get(attachIdx);
    if (!rootId) return null;
    return { atoms, bonds, rootId };
  } catch {
    return null;
  }
}

/**
 * Expands superatom/abbreviated group labels (NO2, Boc, Ph, CF3, COOH, OMe...)
 * into real atoms & bonds with exact attachment connectivity so OpenChemLib
 * computes accurate SMILES, MW, 3D conformers, and Gaussian/ORCA inputs.
 */
export function expandSuperatomsForEngine(drawing: Drawing): Drawing {
  let atoms = [...drawing.atoms];
  let bonds = [...drawing.bonds];
  let changed = false;

  for (const atom of drawing.atoms) {
    if (atom.element in ATOMIC_NUMBERS) continue;
    const key = normalizeGroupKey(atom.element);
    if (!GROUP_DEFINITIONS[key]) continue;
    const parentBond = bonds.find((b) => b.a === atom.id || b.b === atom.id);
    const parentId = parentBond ? (parentBond.a === atom.id ? parentBond.b : parentBond.a) : null;
    const parentAtom = parentId ? atoms.find((a) => a.id === parentId) ?? null : null;
    const sub = buildExpandedGroupSubstructure(key, atom, parentAtom, 54, `exp_${atom.id}`);
    if (!sub) continue;
    changed = true;
    atoms = [...atoms.filter((a) => a.id !== atom.id), ...sub.atoms];
    bonds = [
      ...bonds.map((b) => ({
        ...b,
        a: b.a === atom.id ? sub.rootId : b.a,
        b: b.b === atom.id ? sub.rootId : b.b,
      })),
      ...sub.bonds,
    ];
  }
  return changed ? { atoms, bonds, notes: drawing.notes } : drawing;
}
