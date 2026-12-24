declare module 'openchemlib' {
  const OCL: {
    Molecule: {
      fromSmiles(smiles: string): object;
      fromMolfile(molfile: string): object;
    };
    ConformerGenerator: unknown;
  };
  export default OCL;
  export const Molecule: typeof OCL.Molecule;
  export const ConformerGenerator: typeof OCL.ConformerGenerator;
}
