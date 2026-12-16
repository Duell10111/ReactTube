// TV variant: there is no local database on TV, and the playlist import is
// a phone/tablet feature. Every export of the phone module needs a
// counterpart (checked by `npm run typecheck:platforms`).
import type {LocalPlaylistTrack} from "@/musicImport/saveImportedPlaylist";
import type {ImportEntry, ImportLink} from "@/musicImport/types";

function unavailable(name: string): never {
  throw new Error(`${name} is not available on TV: there is no local database`);
}

export async function createLocalPlaylistWithTracks(
  _id: string,
  _name: string,
  _tracks: LocalPlaylistTrack[],
) {
  unavailable("createLocalPlaylistWithTracks");
}

export async function appendTracksToLocalPlaylist(
  _playlistId: string,
  _tracks: LocalPlaylistTrack[],
) {
  unavailable("appendTracksToLocalPlaylist");
}

export function normalizeTargetPlaylistId(playlistId: string) {
  return playlistId.startsWith("VL") ? playlistId.slice(2) : playlistId;
}

export async function saveImportLink(
  _link: ImportLink,
  _entries: ImportEntry[],
) {
  unavailable("saveImportLink");
}

export async function updateImportLinkSyncMode(
  _id: string,
  _syncMode: ImportLink["syncMode"],
) {
  unavailable("updateImportLinkSyncMode");
}

export async function getImportLink(
  _id: string,
): Promise<ImportLink | undefined> {
  return undefined;
}

export async function getImportEntries(
  _linkId: string,
): Promise<ImportEntry[]> {
  return [];
}

export async function deleteImportLink(_id: string) {
  unavailable("deleteImportLink");
}

export function usePlaylistImportLink(
  _playlistId: string,
): ImportLink | undefined {
  return undefined;
}
