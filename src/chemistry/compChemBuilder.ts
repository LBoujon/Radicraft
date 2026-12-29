import {
  BASIS_SETS,
  buildCompChemInput as coreBuildCompChemInput,
  buildDefaultFragmentStates,
  detect3DFragments,
  isMethodSupportedByEngine,
  METHOD_GROUPS,
  NO_DISP_METHODS,
  ORCA_ONLY_METHODS,
  SOLVENTS,
  type CompChemBuildResult,
  type CompChemOptions,
  type Engine,
  type FragmentChargeMult,
  type JobType,
  type SolventModel,
  type SpinStates,
} from 'chem-core/compChemBuilder';

export type {
  CompChemBuildResult,
  CompChemOptions,
  Engine,
  FragmentChargeMult,
  JobType,
  SolventModel,
  SpinStates,
};

export {
  BASIS_SETS,
  buildDefaultFragmentStates,
  detect3DFragments,
  isMethodSupportedByEngine,
  METHOD_GROUPS,
  NO_DISP_METHODS,
  ORCA_ONLY_METHODS,
  SOLVENTS,
};

export function buildCompChemInput(opts: CompChemOptions): CompChemBuildResult {
  return coreBuildCompChemInput({ ...opts, generatorName: opts.generatorName ?? 'Radicraft' });
}
