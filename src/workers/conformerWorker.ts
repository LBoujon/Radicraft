import * as OCL from 'openchemlib';
import type { Atom3D } from '../types';

type WorkerRequest = {
  molfile: string;
  totalCharge: number;
};

type WorkerResponse =
  | { ok: true; atoms: Atom3D[]; xyzText: string; mol3dText?: string; totalCharge: number }
  | { ok: false; error: string };

let resourcesReady: Promise<void> | null = null;
function ensureWorkerResources(): Promise<void> {
  if (!resourcesReady) {
    const res = (OCL as Record<string, unknown>).Resources as { registerFromUrl?: () => Promise<void> } | undefined;
    if (res && typeof res.registerFromUrl === 'function') {
      resourcesReady = Promise.resolve(res.registerFromUrl()).catch((err) => {
        resourcesReady = null;
        throw err;
      });
    } else {
      resourcesReady = Promise.resolve();
    }
  }
  return resourcesReady;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { molfile, totalCharge } = event.data;
  try {
    await ensureWorkerResources();
    const oclAny = OCL as unknown as {
      Molecule: { fromMolfile: (m: string) => any };
      ConformerGenerator: new (seed?: number) => any;
      ForceFieldMMFF94?: new (mol: any, table: string) => { minimise: () => void };
    };
    const baseMol = oclAny.Molecule.fromMolfile(molfile);
    const withHydrogens = baseMol.getCompactCopy ? baseMol.getCompactCopy() : baseMol;
    if (typeof withHydrogens.addImplicitHydrogens === 'function') {
      withHydrogens.addImplicitHydrogens();
    }
    const atomCount = typeof withHydrogens.getAllAtoms === 'function' ? withHydrogens.getAllAtoms() : 0;
    if (!atomCount || atomCount < 1) {
      const resp: WorkerResponse = { ok: false, error: 'La estructura no contiene átomos válidos.' };
      self.postMessage(resp);
      return;
    }

    const maxTorsionSets = atomCount > 90 ? 1000 : atomCount > 45 ? 5000 : 25000;
    const generator = new oclAny.ConformerGenerator(1);
    generator.initializeConformers(withHydrogens, {
      strategy: 4,
      maxTorsionSets,
      use60degreeSteps: false,
    });
    let molecule =
      generator.getNextConformerAsMolecule?.(withHydrogens) ??
      generator.getOneConformerAsMolecule?.(withHydrogens) ??
      withHydrogens;
    molecule = molecule.toMolecule?.() ?? molecule.getMolecule?.() ?? molecule;

    if (oclAny.ForceFieldMMFF94 && atomCount <= 220) {
      const ff = new oclAny.ForceFieldMMFF94(molecule, 'MMFF94');
      ff.minimise();
    }

    const count = molecule.getAllAtoms();
    if (typeof count !== 'number' || count < 1) {
      const resp: WorkerResponse = { ok: false, error: 'No se pudo generar un conformero 3D.' };
      self.postMessage(resp);
      return;
    }

    const atoms3D: Atom3D[] = [];
    const rows: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const el = molecule.getAtomLabel(i);
      const x = molecule.getAtomX(i);
      const y = molecule.getAtomY(i);
      const z = molecule.getAtomZ(i);
      if (
        typeof el !== 'string' ||
        typeof x !== 'number' ||
        typeof y !== 'number' ||
        typeof z !== 'number' ||
        ![x, y, z].every(Number.isFinite)
      ) {
        const resp: WorkerResponse = { ok: false, error: 'El conformero no contiene coordenadas 3D completas.' };
        self.postMessage(resp);
        return;
      }
      atoms3D.push({ element: el, x, y, z });
      rows.push(`${el} ${x.toFixed(6)} ${y.toFixed(6)} ${z.toFixed(6)}`);
    }

    const xyzText = `${count}\nConformerGenerator + MMFF94 · OpenChemLib\n${rows.join('\n')}\n`;
    const mol3dText = typeof molecule.toMolfile === 'function' ? String(molecule.toMolfile()) : undefined;
    const resp: WorkerResponse = { ok: true, atoms: atoms3D, xyzText, mol3dText, totalCharge };
    self.postMessage(resp);
  } catch (err) {
    const resp: WorkerResponse = {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo generar la geometría 3D.',
    };
    self.postMessage(resp);
  }
};
