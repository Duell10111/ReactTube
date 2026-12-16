// TV variant: the document picker module is not built for tvOS, and the
// import is a phone/tablet feature.
export interface PickedImportFile {
  name: string;
  content: string;
}

export async function pickImportFile(): Promise<PickedImportFile | undefined> {
  throw new Error("Picking files is not available on TV");
}
