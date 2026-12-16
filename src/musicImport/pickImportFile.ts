import {getDocumentAsync} from "expo-document-picker";
import {File} from "expo-file-system";

export interface PickedImportFile {
  name: string;
  content: string;
}

/**
 * Lets the user choose an exported playlist (CSV or text). Resolves to
 * undefined when the picker was cancelled.
 */
export async function pickImportFile(): Promise<PickedImportFile | undefined> {
  const result = await getDocumentAsync({
    // Export tools label CSV files inconsistently; text covers .txt lists.
    type: [
      "text/csv",
      "text/comma-separated-values",
      "text/plain",
      "application/csv",
      "application/vnd.ms-excel",
      "public.comma-separated-values-text",
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) {
    return undefined;
  }
  const asset = result.assets[0];
  const file = new File(asset.uri);
  const content = await file.text();
  return {name: asset.name.replace(/\.[^.]+$/, ""), content};
}
